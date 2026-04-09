import express from 'express';

const app = express();
const port = Number(process.env.PORT || 8787);
const allowedHeaderKeys = ['cookie', 'user-agent', 'referer', 'origin', 'authorization'];

function parseHeadersParam(raw) {
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const normalized = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!allowedHeaderKeys.includes(key)) {
        continue;
      }
      if (typeof value !== 'string' || !value.trim()) {
        continue;
      }
      normalized[key] = value.trim();
    }
    return normalized;
  } catch {
    return {};
  }
}

function isPlaylistContentType(contentType = '') {
  return (
    contentType.includes('application/vnd.apple.mpegurl') ||
    contentType.includes('application/x-mpegurl') ||
    contentType.includes('audio/mpegurl') ||
    contentType.includes('application/mpegurl')
  );
}

function makeProxyPath(targetUrl, headersParam) {
  const out = new URLSearchParams();
  out.set('url', targetUrl);
  if (headersParam) {
    out.set('headers', headersParam);
  }
  return `/api/hls?${out.toString()}`;
}

function rewriteUriLine(line, baseUrl, headersParam) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) {
    return line;
  }

  try {
    const absolute = new URL(trimmed, baseUrl).toString();
    return makeProxyPath(absolute, headersParam);
  } catch {
    return line;
  }
}

function rewriteAttributeUris(line, baseUrl, headersParam) {
  return line.replace(/URI="([^"]+)"/g, (_, uriValue) => {
    try {
      const absolute = new URL(uriValue, baseUrl).toString();
      return `URI="${makeProxyPath(absolute, headersParam)}"`;
    } catch {
      return `URI="${uriValue}"`;
    }
  });
}

app.get('/api/health', (_, res) => {
  res.json({ ok: true });
});

app.get('/api/hls', async (req, res) => {
  const targetUrl = req.query.url;
  const headersParam = typeof req.query.headers === 'string' ? req.query.headers : '';

  if (typeof targetUrl !== 'string' || !targetUrl.trim()) {
    res.status(400).json({ error: 'Missing url query param' });
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    res.status(400).json({ error: 'Invalid url query param' });
    return;
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    res.status(400).json({ error: 'Only http/https URLs are supported' });
    return;
  }

  const outgoingHeaders = parseHeadersParam(headersParam);
  const incomingRange = req.header('range');
  if (incomingRange) {
    outgoingHeaders.range = incomingRange;
  }

  try {
    const upstream = await fetch(parsedUrl, {
      headers: outgoingHeaders,
      redirect: 'follow',
    });

    if (!upstream.ok) {
      let detail = '';
      try {
        const text = await upstream.text();
        detail = text.trim().slice(0, 220);
      } catch {
        detail = '';
      }

      res.status(upstream.status).json({
        error: 'Upstream request failed',
        status: upstream.status,
        statusText: upstream.statusText,
        finalUrl: upstream.url,
        detail,
      });
      return;
    }

    const contentType = upstream.headers.get('content-type') || '';
    const cacheControl = upstream.headers.get('cache-control');
    const acceptRanges = upstream.headers.get('accept-ranges');
    const contentRange = upstream.headers.get('content-range');

    if (cacheControl) {
      res.setHeader('cache-control', cacheControl);
    }
    if (acceptRanges) {
      res.setHeader('accept-ranges', acceptRanges);
    }
    if (contentRange) {
      res.setHeader('content-range', contentRange);
    }

    res.status(upstream.status);

    if (isPlaylistContentType(contentType) || parsedUrl.pathname.endsWith('.m3u8')) {
      const rawText = await upstream.text();
      const rewritten = rawText
        .split('\n')
        .map((line) => rewriteUriLine(rewriteAttributeUris(line, parsedUrl, headersParam), parsedUrl, headersParam))
        .join('\n');

      res.setHeader('content-type', 'application/vnd.apple.mpegurl');
      res.send(rewritten);
      return;
    }

    if (contentType) {
      res.setHeader('content-type', contentType);
    }

    const arrayBuffer = await upstream.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (error) {
    res.status(502).json({
      error: 'Proxy fetch failed',
      detail: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

const server = app.listen(port, () => {
  console.log(`HLS proxy listening on http://localhost:${port}`);
});

server.on('error', async (error) => {
  if (error?.code !== 'EADDRINUSE') {
    console.error('Proxy server failed to start:', error);
    process.exit(1);
    return;
  }

  try {
    const health = await fetch(`http://localhost:${port}/api/health`);
    if (health.ok) {
      console.log(`Port ${port} is already in use by an active proxy instance. Reusing existing server.`);
      process.exit(0);
      return;
    }
  } catch {
    // Keep fallback message below.
  }

  console.error(
    `Port ${port} is already in use by another process. Stop it or run with a different PORT.`
  );
  process.exit(1);
});
