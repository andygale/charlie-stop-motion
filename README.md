# Charlie Stop Motion

A small, install-free stop-motion studio that runs in a web browser. Capture frames with a Mac or connected camera, import existing photos, preview the animation, and export it as a WebM video.

## Run it

Camera permissions require a local web server (opening `index.html` directly may not work).

```bash
python3 server.py
```

Then open [http://localhost:8000](http://localhost:8000) in Chrome, Edge, Firefox, or Safari. Finished videos are saved directly in `savedMovies/`. Video creation works best in Chrome, Edge, or Firefox.

## Features

- Camera capture with optional countdown
- Live 1–3× zoom and adjustable crop positioning
- Onion-skin overlay of the previous frame
- Multi-photo import
- Frame preview and deletion
- Adjustable playback from 1–24 fps
- WebM videos saved directly into `savedMovies/`
- Saved-movie previews, deletion, and ordered clip stitching

All photos remain in the browser and are not uploaded anywhere.
