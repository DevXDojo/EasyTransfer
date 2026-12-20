# EasyTransfer Deployment

This deployment runs:

- Socket.IO signaling server on `127.0.0.1:3000`, published through Nginx.
- coturn STUN/TURN on `3478/tcp`, `3478/udp`, and relay ports `49160-49200/udp`.

## Cloudflare DNS

Replace the example hostnames with your real domain names.

| Name | Type | Target | Proxy status |
| --- | --- | --- | --- |
| `file.ch3nyang.top` | `CNAME` | `<github-user>.github.io` | Proxied or DNS only |
| `signal.ch3nyang.top` | `A` | `82.29.67.202` | Proxied |
| `turn.ch3nyang.top` | `A` | `82.29.67.202` | DNS only |

Notes:

- `signal` can be proxied by Cloudflare because it uses HTTPS/WSS on port `443`.
- `turn` must be DNS only because regular Cloudflare proxy does not proxy TURN UDP traffic.
- Keep SSL/TLS mode as `Full` or `Full (strict)` after the origin certificate is installed.

## Configuration

Only set `VITE_SIGNAL_SERVER_URL` and `VITE_STUN_URL` in the client build. Never put a TURN password or the shared secret in a client build. The signaling server issues one-hour credentials. The client refreshes them every 45 minutes unless using custom ICE servers.

Generate a random `TURN_SECRET` with `openssl rand -hex 32` on the host. Keep it in the server-only env file with mode 600. Both services must use the same value. Upgrading from 3.6 replaces the old TURN username and password and requires restarting both services. Reload older clients for relay support.

Only enable `TRUST_PROXY=1` behind a trusted proxy that overwrites X-Real-IP. If using a CDN, configure Nginx to restore the real client address from [trusted Cloudflare networks](https://www.cloudflare.com/ips/) using [the real IP module](https://developers.cloudflare.com/support/troubleshooting/restoring-visitor-ips/restoring-original-visitor-ips/) before enabling discovery. A shared public IP can include unrelated users. Discovery requires opt-in from each user.

## Server Commands

Create `/opt/easytransfer/deploy/.env` from `deploy/.env.example`, replace the example domains and secret, then start services:

```bash
cd /opt/easytransfer/deploy
docker compose --env-file .env up -d --build
sudo ufw allow 3478/tcp
sudo ufw allow 3478/udp
sudo ufw allow 49160:49200/udp
```

After editing `.env` later, restart the containers:

```bash
cd /opt/easytransfer/deploy
docker compose --env-file .env up -d
```

After DNS points to the VPS, install the Nginx site. The checked-in Nginx
template expects a certificate at `/etc/ssl/easytransfer/`. You can use a
Cloudflare Origin Certificate, or a self-signed certificate when Cloudflare SSL
mode is `Full`.

```bash
cd /opt/easytransfer
set -a
. deploy/.env
set +a
sudo mkdir -p /etc/ssl/easytransfer
sudo openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
  -keyout /etc/ssl/easytransfer/signal.ch3nyang.top.key \
  -out /etc/ssl/easytransfer/signal.ch3nyang.top.crt \
  -subj "/CN=$SIGNAL_DOMAIN" \
  -addext "subjectAltName=DNS:$SIGNAL_DOMAIN"
sudo cp deploy/nginx/easytransfer-signal.conf /etc/nginx/sites-available/easytransfer-signal
sudo sed -i "s/signal.ch3nyang.top/$SIGNAL_DOMAIN/g" /etc/nginx/sites-available/easytransfer-signal
sudo ln -sf /etc/nginx/sites-available/easytransfer-signal /etc/nginx/sites-enabled/easytransfer-signal
sudo nginx -t
sudo systemctl reload nginx
```

If you want a Let's Encrypt certificate instead, temporarily disable Cloudflare
proxy or disable Cloudflare's forced HTTP-to-HTTPS redirect for
`signal.ch3nyang.top`, then run:

```bash
sudo certbot --nginx -d "$SIGNAL_DOMAIN"
```
