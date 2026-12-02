# LaTeX Shape Editor

Draw shapes in a browser and copy the TikZ code. This version is a static site. It needs no Python server, database or build step.

## Run it

Double-click `start.command`, or run:

```sh
npm start
```

Then open http://127.0.0.1:8000. The page loads Konva from the local `docs/assets/vendor` folder, so it works offline once the page is loaded.

## Test it

```sh
npm test
```

The tests check the shape validation, the TikZ output against the original Python version, and that every file the page loads exists.

## Put it on GitHub Pages

1. Push this folder to a GitHub repository.
2. Open **Settings** then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Pick your branch and the **/docs** folder, then save.

The site will be at `https://<user>.github.io/<repository>/`. All asset paths are relative, so a project page works.

## Layout

| Path | Job |
|---|---|
| `docs/index.html` | View: tools, canvas and code box |
| `docs/assets/js/model.js` | Model: shape checks and defaults |
| `docs/assets/js/tikz.js` | Service: TikZ code generator |
| `docs/assets/js/shapes.js` | Konva shape adapter |
| `docs/assets/js/editor.js` | Controller: drawing, history and UI |
| `docs/assets/css/app.css` | Page style |
| `docs/assets/vendor/konva.min.js` | Konva 9.3.22 |
| `tests-js/` | Node tests |

The old FastAPI version is still in `app/`, with its tests in `tests/`. The static site does not use it. Run it with `.venv/bin/uvicorn app.main:app` if you still need it.
