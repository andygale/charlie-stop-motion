const $ = (selector) => document.querySelector(selector);

const elements = {
  stage: $('#stage'), camera: $('#camera'), canvas: $('#playbackCanvas'), onion: $('#onionFrame'),
  empty: $('#emptyState'), badge: $('#stageBadge'), countdown: $('#countdown'), filmstrip: $('#filmstrip'),
  filmstripEmpty: $('#filmstripEmpty'), frameCount: $('#frameCount'), start: $('#startCameraButton'),
  capture: $('#captureButton'), import: $('#importButton'), addMore: $('#addMoreButton'), file: $('#fileInput'),
  clearAll: $('#clearAllButton'),
  zoom: $('#zoomRange'), zoomOutput: $('#zoomOutput'), panX: $('#panXRange'), panY: $('#panYRange'), resetFraming: $('#resetFramingButton'),
  onionToggle: $('#onionToggle'), timer: $('#countdownSelect'), play: $('#playButton'),
  fps: $('#fpsRange'), fpsOutput: $('#fpsOutput'), export: $('#exportButton'), toast: $('#toast'),
  movieGrid: $('#movieGrid'), stitch: $('#stitchButton'), stitchHelp: $('#stitchHelp'),
  about: $('#aboutDialog')
};

const state = { frames: [], movies: [], stitchSelection: [], stream: null, playing: false, capturing: false, exporting: false, cameraView: false, activeIndex: -1, onion: true, timerId: null, zoom: 1, panX: 0, panY: 0 };
const ctx = elements.canvas.getContext('2d');

function toast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => elements.toast.classList.remove('show'), 2500);
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return toast('Camera access is not supported in this browser.');
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: 'user' }, audio: false });
    elements.camera.srcObject = state.stream;
    await elements.camera.play();
    state.cameraView = true;
    elements.stage.classList.remove('empty');
    elements.empty.hidden = true;
    elements.camera.style.display = 'none';
    elements.canvas.style.display = 'block';
    elements.badge.hidden = false;
    elements.capture.disabled = false;
    updateOnion();
  } catch (error) {
    toast(error.name === 'NotAllowedError' ? 'Camera permission was declined. You can still add photos.' : 'Could not start the camera. Try adding photos instead.');
  }
}

function setCanvasSize(width, height) {
  width = width || 1280;
  height = height || 720;
  if (elements.canvas.width !== width) elements.canvas.width = width;
  if (elements.canvas.height !== height) elements.canvas.height = height;
}

function cameraCrop() {
  const videoWidth = elements.camera.videoWidth;
  const videoHeight = elements.camera.videoHeight;
  const outputAspect = 16 / 9;
  let cropWidth = videoWidth;
  let cropHeight = cropWidth / outputAspect;
  if (cropHeight > videoHeight) {
    cropHeight = videoHeight;
    cropWidth = cropHeight * outputAspect;
  }
  cropWidth /= state.zoom;
  cropHeight /= state.zoom;
  const travelX = (videoWidth - cropWidth) / 2;
  const travelY = (videoHeight - cropHeight) / 2;
  const sourceX = travelX + (state.panX / 100) * travelX;
  const sourceY = travelY + (state.panY / 100) * travelY;
  return { sourceX, sourceY, cropWidth, cropHeight };
}

function drawCameraPreview() {
  if (!state.stream || !elements.camera.videoWidth) return false;
  const { sourceX, sourceY, cropWidth, cropHeight } = cameraCrop();
  const outputWidth = Math.min(1920, Math.round(cropWidth));
  setCanvasSize(outputWidth, Math.round(outputWidth * 9 / 16));
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, elements.canvas.width, elements.canvas.height);
  ctx.save();
  ctx.translate(elements.canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(elements.camera, sourceX, sourceY, cropWidth, cropHeight, 0, 0, elements.canvas.width, elements.canvas.height);
  ctx.restore();
  return true;
}

function captureNow() {
  if (!drawCameraPreview()) return;
  addFrame(elements.canvas.toDataURL('image/jpeg', .92));
  elements.stage.animate([{ opacity: 1 }, { opacity: .25 }, { opacity: 1 }], { duration: 180 });
}

async function captureWithTimer() {
  if (state.capturing || state.playing || state.exporting || !state.stream) return;
  state.capturing = true;
  returnToCamera();
  const seconds = Number(elements.timer.value);
  elements.capture.disabled = true;
  for (let count = seconds; count > 0; count -= 1) {
    elements.countdown.textContent = count;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  elements.countdown.textContent = '';
  captureNow();
  state.capturing = false;
  elements.capture.disabled = false;
}

function addFrame(src) {
  state.frames.push(src);
  state.activeIndex = state.frames.length - 1;
  renderFrames();
  if (!state.stream) showStill(state.activeIndex);
  updateOnion();
}

function removeFrame(index) {
  state.frames.splice(index, 1);
  state.activeIndex = Math.min(state.activeIndex, state.frames.length - 1);
  renderFrames();
  updateOnion();
  if (!state.frames.length && !state.stream) showEmpty();
}

function renderFrames() {
  elements.filmstrip.querySelectorAll('.frame').forEach(frame => frame.remove());
  elements.filmstripEmpty.hidden = state.frames.length > 0;
  elements.frameCount.textContent = state.frames.length;
  elements.play.disabled = state.frames.length < 2;
  elements.export.disabled = state.frames.length < 2;
  elements.clearAll.disabled = state.frames.length === 0;
  state.frames.forEach((src, index) => {
    const frame = document.createElement('div');
    frame.className = `frame${index === state.activeIndex ? ' active' : ''}`;
    frame.innerHTML = `<img src="${src}" alt="Frame ${index + 1}"><span class="frame-number">${String(index + 1).padStart(2, '0')}</span><button class="delete-frame" type="button" aria-label="Delete frame ${index + 1}">×</button>`;
    frame.addEventListener('click', (event) => {
      if (event.target.closest('.delete-frame')) return removeFrame(index);
      state.activeIndex = index;
      renderFrames();
      showStill(index);
    });
    elements.filmstrip.append(frame);
  });
  elements.filmstrip.scrollTop = elements.filmstrip.scrollHeight;
}

function showStill(index) {
  state.cameraView = false;
  const image = new Image();
  image.onload = () => {
    setCanvasSize(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, 0, 0, elements.canvas.width, elements.canvas.height);
    elements.camera.style.display = 'none';
    elements.canvas.style.display = 'block';
    elements.onion.style.display = 'none';
    elements.empty.hidden = true;
    elements.stage.classList.remove('empty');
    elements.badge.hidden = true;
  };
  image.src = state.frames[index];
}

function updateOnion() {
  if (state.onion && state.stream && state.frames.length && !state.playing) {
    elements.onion.src = state.frames.at(-1);
    elements.onion.style.display = 'block';
  } else elements.onion.style.display = 'none';
}

function updateFraming() {
  state.zoom = Number(elements.zoom.value);
  state.panX = Number(elements.panX.value);
  state.panY = Number(elements.panY.value);
  elements.zoomOutput.textContent = `${state.zoom.toFixed(1)}×`;
  if (state.cameraView) drawCameraPreview();
}

function resetFraming() {
  elements.zoom.value = 1;
  elements.panX.value = 0;
  elements.panY.value = 0;
  updateFraming();
}

function showEmpty() {
  state.cameraView = false;
  elements.stage.classList.add('empty');
  elements.empty.hidden = false;
  elements.camera.style.display = 'none';
  elements.canvas.style.display = 'none';
  elements.badge.hidden = true;
}

function returnToCamera() {
  if (!state.stream) return;
  state.cameraView = true;
  elements.camera.style.display = 'none';
  elements.canvas.style.display = 'block';
  elements.badge.hidden = false;
  updateOnion();
}

async function drawFrame(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  if (!elements.canvas.width) setCanvasSize(image.naturalWidth, image.naturalHeight);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, elements.canvas.width, elements.canvas.height);
  const scale = Math.min(elements.canvas.width / image.naturalWidth, elements.canvas.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.drawImage(image, (elements.canvas.width - width) / 2, (elements.canvas.height - height) / 2, width, height);
}

async function playFilm() {
  if (state.exporting) return;
  if (state.playing) {
    state.playing = false;
    elements.play.innerHTML = '<span aria-hidden="true">▶</span> Play film';
    returnToCamera();
    return;
  }
  state.playing = true;
  state.cameraView = false;
  elements.play.innerHTML = '<span aria-hidden="true">■</span> Stop film';
  elements.camera.style.display = 'none';
  elements.canvas.style.display = 'block';
  elements.onion.style.display = 'none';
  elements.badge.hidden = true;
  setCanvasSizeFromFirstFrame();
  state.playLoop = runPlayback();
}

async function runPlayback() {
  let index = 0;
  while (state.playing) {
    await drawFrame(state.frames[index]);
    state.activeIndex = index;
    document.querySelectorAll('.frame').forEach((frame, i) => frame.classList.toggle('active', i === index));
    index = (index + 1) % state.frames.length;
    await new Promise(resolve => setTimeout(resolve, 1000 / Number(elements.fps.value)));
  }
}

function setCanvasSizeFromFirstFrame() {
  const image = new Image();
  image.src = state.frames[0];
  setCanvasSize(image.naturalWidth || 1280, image.naturalHeight || 720);
}

async function exportVideo() {
  if (!window.MediaRecorder || !elements.canvas.captureStream) return toast('Video export is not supported in this browser. Try Chrome, Edge, or Firefox.');
  elements.export.disabled = true;
  elements.export.textContent = 'Rendering…';
  // Stop the live camera loop from painting over the canvas while it is being recorded.
  state.exporting = true;
  state.cameraView = false;
  if (state.playing) {
    // Stop playback and let its loop finish so it can't draw over the recording.
    state.playing = false;
    elements.play.innerHTML = '<span aria-hidden="true">▶</span> Play film';
    await state.playLoop;
  }
  elements.onion.style.display = 'none';
  elements.badge.hidden = true;
  const first = new Image();
  first.src = state.frames[0];
  await first.decode();
  setCanvasSize(first.naturalWidth, first.naturalHeight);
  const fps = Number(elements.fps.value);
  const stream = elements.canvas.captureStream(fps);
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 8_000_000 } : undefined);
  const chunks = [];
  recorder.ondataavailable = event => event.data.size && chunks.push(event.data);
  const finished = new Promise(resolve => recorder.onstop = resolve);
  recorder.start();
  for (const frame of state.frames) {
    await drawFrame(frame);
    await new Promise(resolve => setTimeout(resolve, 1000 / fps));
  }
  await new Promise(resolve => setTimeout(resolve, 150));
  recorder.stop();
  await finished;
  const video = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
  const filename = `charlie-stop-motion-${new Date().toISOString().replaceAll(':', '-').slice(0, 19)}.webm`;
  try {
    const response = await fetch('/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': video.type, 'X-Filename': filename },
      body: video
    });
    if (!response.ok) throw new Error(`Save failed (${response.status})`);
    const result = await response.json();
    toast(`Saved to ${result.path}`);
    await loadMovies();
  } catch (error) {
    console.error(error);
    toast('Could not save the film. Start Charlie with server.py.');
  } finally {
    elements.export.innerHTML = 'Save video <span>→</span>';
    elements.export.disabled = false;
    state.exporting = false;
    returnToCamera();
  }
}

function importFiles(files) {
  [...files].filter(file => file.type.startsWith('image/')).forEach(file => {
    const reader = new FileReader();
    reader.onload = () => addFrame(reader.result);
    reader.readAsDataURL(file);
  });
  elements.file.value = '';
}

function clearAllFrames() {
  if (!state.frames.length || !window.confirm(`Erase all ${state.frames.length} frames? This cannot be undone.`)) return;
  state.playing = false;
  state.frames = [];
  state.activeIndex = -1;
  elements.play.innerHTML = '<span aria-hidden="true">▶</span> Play film';
  renderFrames();
  if (state.stream) returnToCamera();
  else showEmpty();
  updateOnion();
  toast('All frames erased.');
}

function deleteLastFrame() {
  if (!state.frames.length || state.playing || state.capturing) return;
  state.frames.pop();
  state.activeIndex = state.frames.length - 1;
  renderFrames();
  if (state.stream) returnToCamera();
  else if (state.frames.length) showStill(state.activeIndex);
  else showEmpty();
  updateOnion();
  toast('Last frame removed.');
}

function handleKeyboardShortcut(event) {
  const target = event.target;
  const isTyping = target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
  if (isTyping || elements.about.open || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.code === 'Space') {
    event.preventDefault();
    captureWithTimer();
  } else if (event.key.toLowerCase() === 'd') {
    event.preventDefault();
    deleteLastFrame();
  }
}

function formatBytes(bytes) {
  return bytes < 1_000_000 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

async function loadMovies() {
  try {
    const response = await fetch('/api/movies');
    if (!response.ok) throw new Error(`Library failed (${response.status})`);
    const result = await response.json();
    state.movies = result.movies;
    state.stitchSelection = state.stitchSelection.filter(name => state.movies.some(movie => movie.name === name));
    renderMovies();
  } catch (error) {
    elements.movieGrid.innerHTML = '<p class="library-empty">Start Charlie with <code>python3 server.py</code> to view saved movies.</p>';
  }
}

function renderMovies() {
  elements.movieGrid.replaceChildren();
  if (!state.movies.length) {
    elements.movieGrid.innerHTML = '<p class="library-empty">Your finished movies will appear here.</p>';
    updateStitchControls();
    return;
  }
  state.movies.forEach(movie => {
    const order = state.stitchSelection.indexOf(movie.name);
    const card = document.createElement('article');
    card.className = `movie-card${order >= 0 ? ' selected' : ''}`;
    card.dataset.movie = movie.name;
    card.innerHTML = `
      <label class="movie-select"><input type="checkbox" ${order >= 0 ? 'checked' : ''}><span class="movie-order">${order + 1}</span><span>Add to stitch</span></label>
      <video controls preload="metadata" src="${movie.url}?v=${encodeURIComponent(movie.modified)}"></video>
      <div class="movie-meta"><div><p class="movie-name" title="${movie.name}">${movie.name}</p><p class="movie-date">${new Date(movie.modified).toLocaleString()} · ${formatBytes(movie.size)}</p></div><button class="movie-delete" type="button">Delete</button></div>`;
    card.querySelector('input').addEventListener('change', event => toggleMovieSelection(movie.name, event.target.checked));
    card.querySelector('.movie-delete').addEventListener('click', () => deleteMovie(movie.name));
    elements.movieGrid.append(card);
  });
  updateStitchControls();
}

function toggleMovieSelection(name, selected) {
  if (selected && !state.stitchSelection.includes(name)) state.stitchSelection.push(name);
  if (!selected) state.stitchSelection = state.stitchSelection.filter(movie => movie !== name);
  renderMovies();
}

function updateStitchControls() {
  const count = state.stitchSelection.length;
  elements.stitch.disabled = count < 2;
  elements.stitchHelp.textContent = count ? `${count} selected in numbered order` : 'Select clips in playback order';
}

async function deleteMovie(name) {
  if (!window.confirm(`Permanently delete ${name}?`)) return;
  try {
    const response = await fetch(`/api/movies/${encodeURIComponent(name)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error();
    toast('Movie deleted.');
    await loadMovies();
  } catch (error) {
    toast('Could not delete that movie.');
  }
}

async function stitchMovies() {
  if (state.stitchSelection.length < 2) return;
  elements.stitch.disabled = true;
  elements.stitch.textContent = 'Stitching…';
  try {
    const response = await fetch('/api/stitch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ movies: state.stitchSelection })
    });
    if (!response.ok) throw new Error(`Stitch failed (${response.status})`);
    const result = await response.json();
    state.stitchSelection = [];
    await loadMovies();
    toast(`Saved to ${result.path}`);
  } catch (error) {
    toast('Could not stitch those movies.');
  } finally {
    elements.stitch.textContent = 'Stitch selected';
    updateStitchControls();
  }
}

function renderLiveCamera() {
  if (state.cameraView && !state.playing && !state.exporting) drawCameraPreview();
  requestAnimationFrame(renderLiveCamera);
}

elements.start.addEventListener('click', startCamera);
elements.capture.addEventListener('click', captureWithTimer);
[elements.import, elements.addMore].forEach(button => button.addEventListener('click', () => elements.file.click()));
elements.file.addEventListener('change', event => importFiles(event.target.files));
elements.clearAll.addEventListener('click', clearAllFrames);
window.addEventListener('keydown', handleKeyboardShortcut);
[elements.zoom, elements.panX, elements.panY].forEach(control => control.addEventListener('input', updateFraming));
elements.resetFraming.addEventListener('click', resetFraming);
elements.onionToggle.addEventListener('click', () => {
  state.onion = !state.onion;
  elements.onionToggle.setAttribute('aria-checked', state.onion);
  updateOnion();
});
elements.play.addEventListener('click', playFilm);
elements.fps.addEventListener('input', () => elements.fpsOutput.textContent = `${elements.fps.value} fps`);
elements.export.addEventListener('click', exportVideo);
elements.stitch.addEventListener('click', stitchMovies);
elements.camera.addEventListener('click', returnToCamera);
$('#aboutButton').addEventListener('click', () => elements.about.showModal());
$('#closeDialogButton').addEventListener('click', () => elements.about.close());
elements.about.addEventListener('click', event => { if (event.target === elements.about) elements.about.close(); });
window.addEventListener('beforeunload', () => state.stream?.getTracks().forEach(track => track.stop()));
requestAnimationFrame(renderLiveCamera);
loadMovies();
