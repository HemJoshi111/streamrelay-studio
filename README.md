<h1>
	<img src="public/favicon.svg" alt="StreamRelay Studio" width="28" valign="middle" />
	StreamRelay Studio
</h1>

A modern HLS stream player with an optional local relay proxy for testing, debugging, and playing CORS-protected or signed `.m3u8` streams.

- Repository: [StreamRelay Studio](https://github.com/HemJoshi111/streamrelay-studio)

## Tech Stack

![Frontend](https://img.shields.io/badge/Frontend-Vite%20%2B%20Vanilla%20JavaScript-61DAFB.svg)
![Backend](https://img.shields.io/badge/Backend-Node.js%20%2B%20Express-3C873A.svg)
![Player](https://img.shields.io/badge/Player-hls.js-1E88E5.svg)
![Proxy](https://img.shields.io/badge/Proxy-Local%20Relay%20API-7C3AED.svg)
![Styling](https://img.shields.io/badge/Styling-Custom%20HTML%20%2B%20CSS-06B6D4.svg)
![Architecture](https://img.shields.io/badge/Architecture-Client--Server%20%28REST%29-111827.svg)

### Stack Details

### Frontend

- Vite
- Vanilla JavaScript
- `hls.js` for adaptive HLS playback
- Responsive custom UI with HTML and CSS

### Backend

- Node.js
- Express
- Local relay proxy for playlist, segment, and key requests
- Optional header forwarding for authorized streams

## Project Structure

```text
streamrelay-studio/
├── backend/                 # Express relay proxy server
│   └── server.js
├── public/                  # Static assets for README and app
│   └── favicon.svg
├── src/                     # Frontend source code
│   ├── main.js
│   └── styles.css
├── .editorconfig
├── .env.example
├── .gitignore
├── index.html               # Frontend entry HTML
├── package.json
├── package-lock.json
├── README.md
└── vite.config.js
```

## Getting Started - How to Run Locally

## 1. Clone the repository

```bash
git clone https://github.com/HemJoshi111/streamrelay-studio.git
cd streamrelay-studio
```

## 2. Install dependencies

```bash
npm install
```

## 3. Configure environment variables

The project works with the default backend port, but you can override it if needed.

Create a `.env` file in the project root if you want to change the relay port:

```env
PORT=8787
```

You can use `.env.example` as a reference.

## 4. Run the development app

```bash
npm run dev
```

This starts:

- Frontend dev server: `http://localhost:5173`
- Backend relay API: `http://localhost:8787`

If port `5173` is busy, Vite may choose another free port.

## 5. Open in browser

Go to the URL printed by Vite, then paste an HLS stream URL and click `Play Stream`.

## Available Scripts

- `npm run dev` - Start frontend and backend together
- `npm run dev:client` - Start only the Vite frontend
- `npm run dev:server` - Start only the backend relay server
- `npm run build` - Build the production frontend bundle
- `npm run preview` - Preview the production build locally

## Using the Player

1. Paste an HLS master or media URL.
2. Enable proxy mode for streams that need relay support.
3. Optionally provide `Cookie`, `User-Agent`, and `Referer` values.
4. Click `Play Stream`.
5. Use `Clear Log` to reset the event log when testing multiple streams.

Tip: you can auto-load a stream with a query parameter:

```text
http://localhost:5173/?stream=<url-encoded-m3u8-url>
```

## Common Errors

- `403 Forbidden` in proxy mode usually means the upstream provider denied access.
- Common causes include expired tokens, cookie mismatch, geo restrictions, or missing provider-side authorization context.
- The app shows proxy preflight details in the log to make diagnosis easier.

## Security Notes

- Use only streams you are authorized to access.
- This project does not bypass provider authorization controls.
- Infrastructure-controlled headers like `X-Forwarded-For` are intentionally not spoofed.

## Author

[![Er. Hem Joshi](https://img.shields.io/badge/Er.%20Hem%20Joshi-1F2937?style=flat&logo=github&logoColor=white)](https://github.com/HemJoshi111)

## License

No license file is included yet.
