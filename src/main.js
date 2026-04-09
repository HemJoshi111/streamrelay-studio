import Hls from 'hls.js';
import './styles.css';

const form = document.querySelector('#player-form');
const urlInput = document.querySelector('#stream-url');
const playBtn = document.querySelector('#play-btn');
const stopBtn = document.querySelector('#stop-btn');
const sampleBtn = document.querySelector('#sample-btn');
const clearLogBtn = document.querySelector('#clear-log-btn');
const useProxyEl = document.querySelector('#use-proxy');
const cookieInput = document.querySelector('#cookie-input');
const uaInput = document.querySelector('#ua-input');
const refererInput = document.querySelector('#referer-input');
const video = document.querySelector('#video');
const overlay = document.querySelector('#overlay');
const statusEl = document.querySelector('#status');
const levelEl = document.querySelector('#level');
const latencyEl = document.querySelector('#latency');
const logEl = document.querySelector('#log');

const SAMPLE_URL = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const STORAGE_KEY = 'streamrelay.lastStreamUrl';

const headerAliasMap = {
  cookie: 'cookie',
  'user-agent': 'user-agent',
  useragent: 'user-agent',
  referer: 'referer',
  referrer: 'referer',
  origin: 'origin',
  authorization: 'authorization',
};

let hls;

function parseExternalPlayerSyntax(rawUrl) {
  const input = rawUrl.trim();
  const headerSyntaxIndex = input.indexOf('|');

  if (headerSyntaxIndex === -1) {
    return {
      baseUrl: input,
      hadHeaderSyntax: false,
      extractedHeaders: {},
    };
  }

  const baseUrl = input.slice(0, headerSyntaxIndex);
  const headerPart = input.slice(headerSyntaxIndex + 1);
  const extractedHeaders = {};

  const params = new URLSearchParams(headerPart);
  for (const [rawKey, rawValue] of params.entries()) {
    const normalizedKey = headerAliasMap[rawKey.trim().toLowerCase()];
    if (!normalizedKey) {
      continue;
    }

    const value = rawValue.trim();
    if (!value) {
      continue;
    }

    extractedHeaders[normalizedKey] = value;
  }

  return {
    baseUrl,
    hadHeaderSyntax: true,
    extractedHeaders,
  };
}

function normalizeStreamUrl(rawUrl) {
  let streamUrl = rawUrl.trim();

  if (streamUrl.includes('|')) {
    streamUrl = streamUrl.slice(0, streamUrl.indexOf('|'));
  }

  if (streamUrl.endsWith('?')) {
    streamUrl = streamUrl.slice(0, -1);
  }

  return streamUrl;
}

function getManualProxyHeaders() {
  const out = {};
  if (cookieInput.value.trim()) {
    out.cookie = cookieInput.value.trim();
  }
  if (uaInput.value.trim()) {
    out['user-agent'] = uaInput.value.trim();
  }
  if (refererInput.value.trim()) {
    out.referer = refererInput.value.trim();
  }
  return out;
}

function hydrateManualHeaders(headers) {
  if (!cookieInput.value.trim() && headers.cookie) {
    cookieInput.value = headers.cookie;
  }
  if (!uaInput.value.trim() && headers['user-agent']) {
    uaInput.value = headers['user-agent'];
  }
  if (!refererInput.value.trim() && headers.referer) {
    refererInput.value = headers.referer;
  }
}

function buildProxyUrl(streamUrl, headers) {
  const params = new URLSearchParams();
  params.set('url', streamUrl);
  const headerEntries = Object.entries(headers);
  if (headerEntries.length > 0) {
    params.set('headers', JSON.stringify(headers));
  }
  return `/api/hls?${params.toString()}`;
}

function log(message) {
  const time = new Date().toLocaleTimeString();
  const line = `[${time}] ${message}`;
  if (logEl.textContent === 'No events yet.') {
    logEl.textContent = line;
  } else {
    logEl.textContent = `${line}\n${logEl.textContent}`;
  }
}

function clearLog() {
  logEl.textContent = 'No events yet.';
}

function setStatus(text) {
  statusEl.textContent = text;
}

function setOverlay(text) {
  overlay.textContent = text;
}

async function runProxyPreflight(playbackUrl) {
  try {
    const response = await fetch(playbackUrl, {
      method: 'GET',
      headers: {
        Range: 'bytes=0-1',
      },
    });

    if (response.ok) {
      log(`Proxy preflight OK (${response.status})`);
      return { ok: true };
    }

    let detail = '';
    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('application/json')) {
      try {
        const payload = await response.json();
        if (payload?.detail) {
          detail = String(payload.detail);
        } else if (payload?.error) {
          detail = String(payload.error);
        }
      } catch {
        detail = '';
      }
    } else {
      const text = await response.text();
      detail = text.trim().slice(0, 160);
    }

    return {
      ok: false,
      status: response.status,
      statusText: response.statusText,
      detail,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      statusText: 'Request failed',
      detail: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

function destroyPlayer() {
  if (hls) {
    hls.destroy();
    hls = undefined;
  }
  video.pause();
  video.removeAttribute('src');
  video.load();
  levelEl.textContent = 'N/A';
  latencyEl.textContent = 'N/A';
  setStatus('Stopped');
  setOverlay('Stopped');
  log('Playback stopped');
}

function loadWithHls(streamUrl, displayUrl = streamUrl) {
  if (!Hls.isSupported()) {
    setStatus('Unsupported browser');
    setOverlay('HLS not supported in this browser');
    log('hls.js and native HLS are both unavailable');
    return;
  }

  hls = new Hls({
    lowLatencyMode: true,
    backBufferLength: 90,
    maxLiveSyncPlaybackRate: 1.5,
  });

  hls.on(Hls.Events.MEDIA_ATTACHED, () => {
    log('Video element attached');
  });

  hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
    setStatus(`Manifest loaded (${data.levels.length} quality levels)`);
    setOverlay('Buffering...');
    log(`Manifest parsed with ${data.levels.length} variants`);
    video
      .play()
      .then(() => {
        setStatus('Playing');
        setOverlay('Live');
        log('Playback started');
      })
      .catch((err) => {
        setStatus('Autoplay blocked');
        setOverlay('Press Play to start');
        log(`Autoplay blocked: ${err.message}`);
      });
  });

  hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
    levelEl.textContent = `${data.level}`;
  });

  hls.on(Hls.Events.ERROR, (_, data) => {
    const errorLine = `${data.type} | ${data.details}`;
    log(`hls.js error: ${errorLine}`);

    if (data.fatal) {
      setStatus(`Fatal error: ${data.details}`);
      setOverlay('Stream error');
      switch (data.type) {
        case Hls.ErrorTypes.NETWORK_ERROR:
          log('Attempting network recovery...');
          hls.startLoad();
          break;
        case Hls.ErrorTypes.MEDIA_ERROR:
          log('Attempting media recovery...');
          hls.recoverMediaError();
          break;
        default:
          hls.destroy();
          break;
      }
    }
  });

  hls.loadSource(streamUrl);
  hls.attachMedia(video);

  setStatus('Loading stream...');
  setOverlay('Connecting...');
  log(`Loading ${displayUrl}`);
}

async function loadStream(url) {
  if (!url || !url.trim()) {
    setStatus('Invalid URL');
    setOverlay('Please enter a stream URL');
    log('No stream URL was provided');
    return;
  }

  const parsed = parseExternalPlayerSyntax(url);
  const streamUrl = normalizeStreamUrl(parsed.baseUrl);
  if (!streamUrl) {
    setStatus('Invalid URL');
    setOverlay('Please enter a stream URL');
    log('Stream URL became empty after normalization');
    return;
  }

  localStorage.setItem(STORAGE_KEY, url.trim());

  if (parsed.hadHeaderSyntax) {
    log('Detected external-player header syntax in the URL');
    hydrateManualHeaders(parsed.extractedHeaders);
  }

  const useProxy = useProxyEl.checked;
  const outgoingHeaders = {
    ...parsed.extractedHeaders,
    ...getManualProxyHeaders(),
  };
  const playbackUrl = useProxy ? buildProxyUrl(streamUrl, outgoingHeaders) : streamUrl;

  if (useProxy) {
    log('Routing playback through backend proxy /api/hls');

    const preflight = await runProxyPreflight(playbackUrl);
    if (!preflight.ok) {
      const statusPart = preflight.status ? `${preflight.status} ${preflight.statusText}` : preflight.statusText;
      const detailPart = preflight.detail ? ` - ${preflight.detail}` : '';
      setStatus(`Proxy denied: ${statusPart}`);
      setOverlay('Access denied');
      log(`Proxy preflight failed: ${statusPart}${detailPart}`);
      return;
    }
  } else if (parsed.hadHeaderSyntax) {
    log('Proxy disabled: embedded header directives will be ignored in direct browser mode');
  }

  if (hls) {
    hls.destroy();
  }

  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = playbackUrl;
    video
      .play()
      .then(() => {
        setStatus('Playing (native HLS)');
        setOverlay('Live');
        log('Playing via native HLS support');
      })
      .catch((err) => {
        // Some browsers report native support but still fail for specific streams.
        // If possible, fallback to hls.js before giving up.
        if (Hls.isSupported()) {
          log(`Native playback failed (${err.message}); trying hls.js fallback`);
          loadWithHls(playbackUrl, streamUrl);
          return;
        }

        setStatus('Playback failed');
        setOverlay('Playback blocked');
        log(`Native playback error: ${err.message}`);
      });
    return;
  }

  loadWithHls(playbackUrl, streamUrl);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  playBtn.disabled = true;
  await loadStream(urlInput.value);
  playBtn.disabled = false;
});

stopBtn.addEventListener('click', () => {
  destroyPlayer();
});

sampleBtn.addEventListener('click', () => {
  urlInput.value = SAMPLE_URL;
  loadStream(SAMPLE_URL);
});

clearLogBtn.addEventListener('click', () => {
  clearLog();
});

video.addEventListener('playing', () => {
  setStatus('Playing');
  setOverlay('Live');
});

video.addEventListener('pause', () => {
  if (!video.ended) {
    setStatus('Paused');
    setOverlay('Paused');
  }
});

video.addEventListener('waiting', () => {
  setStatus('Buffering...');
  setOverlay('Buffering...');
});

video.addEventListener('timeupdate', () => {
  if (
    !Number.isFinite(video.duration) &&
    Number.isFinite(video.currentTime) &&
    video.seekable.length > 0
  ) {
    const liveEdge = video.seekable.end(video.seekable.length - 1);
    latencyEl.textContent = `${Math.max(0, liveEdge - video.currentTime).toFixed(1)}s`;
  } else {
    latencyEl.textContent = 'N/A';
  }
});

video.addEventListener('error', () => {
  const mediaError = video.error;
  if (!mediaError) {
    return;
  }

  setStatus('Playback error');
  setOverlay('Stream error');

  const codeMap = {
    1: 'MEDIA_ERR_ABORTED',
    2: 'MEDIA_ERR_NETWORK',
    3: 'MEDIA_ERR_DECODE',
    4: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
  };
  const codeName = codeMap[mediaError.code] || `UNKNOWN_CODE_${mediaError.code}`;
  log(`Video element error: ${codeName}`);
});

const saved = localStorage.getItem(STORAGE_KEY);
if (saved) {
  urlInput.value = saved;
  log('Restored previously used stream URL');
}

const urlParams = new URLSearchParams(window.location.search);
const streamFromQuery = urlParams.get('stream');
if (streamFromQuery) {
  urlInput.value = streamFromQuery;
  log('Loaded stream URL from query parameter');
  loadStream(streamFromQuery);
}
