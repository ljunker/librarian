# Librarian

Simple mobile-first web app to scan a shelf QR code and an ISBN barcode, then store the mapping.

## Run (Docker)

```bash
docker compose up --build
```

Open `http://<server-ip>:8000` on your phone.

Note: Mobile browsers often require HTTPS for camera access. If scanning fails on iOS/Safari, use HTTPS via a reverse proxy (Caddy/Nginx) or a LAN-only certificate.

## Data

SQLite database stored in the Docker volume `librarian-data`.

## API

- `POST /api/scan` with `{ "shelf_qr": "...", "isbn": "..." }`
- `GET /api/mappings`
- `DELETE /api/mappings/{id}`
