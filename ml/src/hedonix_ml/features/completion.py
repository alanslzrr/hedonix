"""Complete partial inputs from the most similar training homes.

The model is fitted on rows that describe 79 fields, while a person provides
a handful. The preprocessor cannot tell "not provided" from "absent": an
omitted kitchen quality is encoded as ``NA`` (below *Poor*) and omitted floor
areas add up to zero, so partial inputs are priced far too low.

:class:`SimilarHomesCompleter` fills the omitted fields before the pipeline
runs. It finds the training homes closest to the provided fields and takes
the median (numeric) or the most frequent value (categorical) among them.
Values therefore stay mutually consistent: a home without a garage is
completed from homes without a garage. Provided values are never changed.

The effect is measured in ``models/partial_input_report.json``; see ADR-0013.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
import pandas as pd

from hedonix_ml.constants import NUMERIC_ORDINAL_FEATURES
from hedonix_ml.io.schema import Schema

DEFAULT_NEIGHBORS = 5


def is_provided(value: Any) -> bool:
    """Whether a caller gave a value; ``None``, ``NaN`` and blank strings do not count."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return False
    return not bool(pd.isna(value))


class SimilarHomesCompleter:
    """Fill omitted fields from the nearest training rows.

    The distance is the sum over the provided fields of the absolute
    difference in standard deviations (numeric) or a 0/1 mismatch
    (categorical). With no provided field, the whole training set is used.

    Args:
        frame: Training rows as returned by the loader.
        schema: Column metadata.
        n_neighbors: Rows that vote for each omitted field.
    """

    def __init__(
        self,
        frame: pd.DataFrame,
        *,
        schema: Schema | None = None,
        n_neighbors: int = DEFAULT_NEIGHBORS,
    ) -> None:
        if n_neighbors < 1 or n_neighbors > len(frame):
            msg = f"n_neighbors must be between 1 and {len(frame)}, got {n_neighbors}"
            raise ValueError(msg)

        schema = schema or Schema.default()
        self._features = schema.all_features
        self._numeric = frozenset(
            (*schema.numeric, *schema.temporal, *NUMERIC_ORDINAL_FEATURES)
        ).intersection(self._features)
        self._n_neighbors = n_neighbors

        self._columns: dict[str, np.ndarray] = {}
        self._scales: dict[str, float] = {}
        for name in self._features:
            if name in self._numeric:
                values = pd.to_numeric(frame[name], errors="coerce").to_numpy(dtype=float)
                self._columns[name] = values
                self._scales[name] = float(np.nanstd(values)) or 1.0
            else:
                self._columns[name] = np.array(
                    [str(v) if is_provided(v) else None for v in frame[name]], dtype=object
                )

    def complete(self, partial: Mapping[str, Any]) -> dict[str, Any]:
        """Return a value for every feature, keeping the provided ones.

        A field that is missing in most of the similar homes stays ``None``,
        which is how the dataset represents, for example, the construction
        year of a garage that does not exist.
        """
        provided = {
            name: partial[name] for name in self._features if is_provided(partial.get(name))
        }
        neighbors = self._nearest(provided)
        return {
            name: provided[name] if name in provided else self._consensus(name, neighbors)
            for name in self._features
        }

    def _nearest(self, provided: Mapping[str, Any]) -> np.ndarray:
        n_rows = len(self._columns[self._features[0]])
        if not provided:
            return np.arange(n_rows)

        distance = np.zeros(n_rows)
        for name, value in provided.items():
            column = self._columns[name]
            if name in self._numeric:
                difference = np.abs(column - float(value)) / self._scales[name]
                distance += np.nan_to_num(difference, nan=1.0)
            else:
                distance += column != str(value)
        # A stable sort resolves ties by dataset order, so results are repeatable.
        return np.argsort(distance, kind="stable")[: self._n_neighbors]

    def _consensus(self, name: str, neighbors: np.ndarray) -> Any:
        values = self._columns[name][neighbors]
        known = values[~pd.isna(values)]
        if 2 * len(known) < len(values):
            return None
        if name in self._numeric:
            return float(np.median(known))
        levels, counts = np.unique(known.astype(str), return_counts=True)
        return str(levels[np.argmax(counts)])
