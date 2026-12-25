"""Training orchestration.

Public surface kept narrow — most callers should use :func:`train`
directly or the CLI (``python -m hedonix_ml.training.train``).
"""

from hedonix_ml.training.splits import (
    Split,
    documented_outlier_mask,
    make_split,
    stratify_target,
)
from hedonix_ml.training.train import TrainingResult, train
from hedonix_ml.training.tuning import alpha_table, best_alpha, make_ridge_search

__all__ = [
    "Split",
    "TrainingResult",
    "alpha_table",
    "best_alpha",
    "documented_outlier_mask",
    "make_ridge_search",
    "make_split",
    "stratify_target",
    "train",
]
