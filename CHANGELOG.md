# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- Docker Compose configuration with PostgreSQL, migrations, API and web application.
- Script that creates the secret and the password hash of the demo user.
- Configurable chat endpoint, model, reasoning effort, temperature and presence penalty for
  the description parser.
- Completion of omitted fields from similar homes, and the number of stated and
  completed fields in the API response, the result and the history.
- Evaluation of partial inputs, results per cross-validation fold, hold-out predictions
  and figures for both models.
- Choice of the Ridge regularisation by cross-validation inside the training split.
- Shares of close estimates and signed error for homes below $100,000 in the evaluation
  report.
- 30 descriptions without dataset codes for the parser evaluation, with latency and
  exact matches in the report.
- Parser results with a local model for the template set and the new descriptions, with
  the recall and the accuracy of the stated fields, the unstated values and the omitted
  fields.
- Comparison of the sampling settings of the parser on separate development descriptions.
- Tests of the prediction history on a PostgreSQL server and of the estimate page in a
  browser environment.

### Changed

- The web application connects to PostgreSQL with `node-postgres`.
- The description parser sends a JSON Schema with every field and category code, and
  accepts numbers written as text.
- The description parser sends a temperature and a presence penalty of 0.
- The API and the web application reject unknown field names and category codes that are
  not in the dataset.
- The estimate page uses plain labels and marks the values that the user edits. The history
  shows the main details of each home and the submitted fields as a list.
- The default time limit of the description parser is 30 seconds instead of 15.
- The model was trained again after the correction of the category codes.
- The fonts are part of the repository dependencies.
- Metadata stores the dataset path relative to the repository.

### Fixed

- The Ridge baseline used a fixed regularisation that had not been tuned. The reason for
  the served model in ADR-0006 depended on it and was replaced.
- The expected fields of the descriptions without dataset codes were incomplete, so correct
  answers counted as errors.
- The description was deleted from the page after the extraction.
- The fields of the previous home stayed visible after starting a new estimate.
- After a field was emptied, the form treated every extracted value as edited, and a second
  description did not replace them.
- Long answers of the language model were cut off and failed.
- The documents described the neighbourhood encoding as a smoothed mean instead of a median.
- Category codes with a space were loaded with quotation marks.
- The web form offered `?` instead of `NA` for missing elements.
- The API returned an internal error instead of 503 while the model was not loaded.
- An error in the confidence or in the list of missing fields discarded all fields that
  the description parser had extracted.
- Database errors showed SQL text on the history page.
- The history showed dates in the time zone of the server.
- The estimate page stayed in the loading state when the server did not answer.
