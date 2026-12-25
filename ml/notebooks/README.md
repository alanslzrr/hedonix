# Notebooks

`01_eda.ipynb` contains the exploratory analysis. Its findings are written up in
[`docs/eda/report.md`](../../docs/eda/report.md).

Each notebook has a paired `.py` file in percent format, kept in step with
[Jupytext](https://jupytext.readthedocs.io), because differences in it are readable.
Outputs are removed before a commit by `nbstripout`.

```bash
uv run jupyter lab ml/notebooks/01_eda.ipynb
uv run jupytext --sync ml/notebooks/01_eda.py    # after editing either file
```

Code that the pipeline needs belongs in `ml/src/hedonix_ml`, with tests.
