# FarmLens Vision Eval Harness

This directory holds the evaluation infrastructure for the vision pipeline.
Running `npm run eval:vision` in `server/` exercises `analyzeImage` against
labeled real-world photos and reports accuracy, consistency, and per-model
latency — without touching any route or test file.

---

## Directory layout

```
server/eval/
├── README.md           ← this file
├── manifest.json       ← labeled image list (edit this to add entries)
├── images/             ← drop your labeled .jpg / .png / .webp files here
│   └── .gitkeep
└── results/            ← timestamped JSON outputs from each run (gitignored)
```

---

## manifest.json format

`manifest.json` is a JSON array of objects.  Each object describes one
labeled image that the harness will evaluate:

```json
[
  {
    "filename": "tomato_early_blight_01.jpg",
    "expectedDisease": "Early Blight",
    "expectedSeverity": "Medium"
  },
  {
    "filename": "healthy_tomato_01.jpg",
    "expectedDisease": "Healthy",
    "expectedSeverity": "None"
  }
]
```

## Current golden dataset (8 entries)

| Filename | Expected disease | Severity |
|---|---|---|
| `tomato_early_blight_01.jpg` | Early Blight | Medium |
| `tomato_late_blight_01.jpg` | Late Blight | High |
| `wheat_rust_01.jpg` | Wheat Rust | Medium |
| `corn_northern_leaf_blight_01.jpg` | Northern Leaf Blight | Low |
| `cotton_bacterial_blight_01.jpg` | Bacterial Blight | High |
| `rice_blast_01.jpg` | Rice Blast | Medium |
| `healthy_tomato_01.jpg` | Healthy | None |
| `healthy_wheat_01.jpg` | Healthy | None |

The corresponding image files are **not** committed to git (they live in `eval/images/` which is gitignored).
Add your labeled photos matching these filenames to run the harness.

| Field              | Type   | Notes                                                                       |
|--------------------|--------|-----------------------------------------------------------------------------|
| `filename`         | string | Basename of the image file inside `server/eval/images/`.                   |
| `expectedDisease`  | string | The human-verified disease label. Comparison is case-insensitive + trimmed. |
| `expectedSeverity` | string | One of `Low`, `Medium`, `High`, `None`. Case-insensitive comparison.        |

**Important:** every filename listed in the manifest must exist in `images/`.
If a file is missing the harness records a *"missing file"* error for that
entry and skips it — it does **not** crash the whole run.

---

## Adding images

1. Copy your labeled photos into `server/eval/images/`.
2. Add a matching entry to `manifest.json`.
3. Run `npm run eval:vision` from the `server/` directory.

The images folder is gitignored (real farm photos should not bloat the repo).
Only `.gitkeep` is tracked so the folder itself is preserved in version control.

---

## CLI flags

| Flag        | Default | Description                                           |
|-------------|---------|-------------------------------------------------------|
| `--runs=N`  | `3`     | Number of times each image is passed to `analyzeImage`. |

Example:

```sh
npm run eval:vision -- --runs=5
```

---

## Output

Each run writes a full JSON result file to `server/eval/results/<timestamp>.json`
alongside the console summary.  These files are gitignored so they stay local.

The console summary includes:

- **Overall accuracy** — % of entries where majority-vote matched the expected label
- **Overall consistency** — % of entries where all N runs agreed with each other
- **Per-model breakdown** — which model served each successful call and its average latency
- **Failures list** — entries with missing files, all-invalid runs, or label mismatches
