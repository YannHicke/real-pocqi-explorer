# Real-POCQi Explorer

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/YannHicke/real-pocqi-explorer)

Static browser for the `jjfenglab/Real-POCQi` benchmark answers and pairwise ratings.

## Local development

```bash
python3 -m http.server 8123
```

Then open http://127.0.0.1:8123/.

## Render deployment

This repo includes `render.yaml` for a Render Static Site. The site has no build step; Render publishes the repository root.

Source dataset: https://huggingface.co/datasets/jjfenglab/Real-POCQi

The dataset answers are AI-generated clinical responses from the benchmark and should be independently verified.
