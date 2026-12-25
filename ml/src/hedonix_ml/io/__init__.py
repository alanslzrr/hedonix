"""Dataset and artifact I/O.

Narrow public surface: outside callers depend on the loader and the
schema, not on internal helpers. Re-exporting from this module
permits internal refactors without breaking downstream imports.
"""

from hedonix_ml.io.loaders import (
    EXPECTED_RAW_SHAPE,
    AmesHousingLoader,
    LoadResult,
)
from hedonix_ml.io.outliers import documented_outlier_mask
from hedonix_ml.io.schema import Schema

__all__ = [
    "EXPECTED_RAW_SHAPE",
    "AmesHousingLoader",
    "LoadResult",
    "Schema",
    "documented_outlier_mask",
]
