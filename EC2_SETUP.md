# EC2 Server Setup Guide

## Running Flux Scraper on Ubuntu EC2 with Browser UI

Since TikTok requires manual login/captcha solving, you need a browser UI even on a headless server.

### Prerequisites

1. **Install Xvfb (Virtual Frame Buffer)**

   Xvfb creates a virtual display, allowing GUI applications to run without a physical screen.

   ```bash
   sudo apt update
   sudo apt install -y xvfb
   ```

2. **Verify Playwright Browsers are Installed**

   ```bash
   npx playwright install chromium
   npx playwright install-deps chromium
   ```

### Running the Scraper

#### On EC2 Server (with Xvfb)

```bash
npm run flux:server
```

This uses `xvfb-run` which automatically creates a virtual display and runs the browser UI there.

#### On Local Machine (Mac/Windows)

```bash
npm run flux
```

This runs normally with the browser window visible on your screen.

---

## How It Works

### Configuration

The `.env` file is set to:
- `TIKTOK_SCRAPER_HEADLESS=false` - Browser UI is visible
- `MANUAL_CAPTCHA_WAIT=45000` - 45 seconds wait time for manual intervention

### What Happens During Scraping

1. **Browser Opens** - You'll see the browser window (via Xvfb on server)
2. **TikTok Login/Captcha** - If prompted, you have 45 seconds to manually solve it
3. **Continues Automatically** - After manual intervention, scraping proceeds
4. **Amazon & Walmart** - Scrapes products from both marketplaces
5. **Data Saved** - All data stored in MongoDB

---

## Option 2: VNC Server (If You Need to See the Browser)

If you need to actually **see** what's happening on the EC2 server in real-time:

### 1. Install VNC Server

```bash
sudo apt update
sudo apt install -y tightvncserver

# Start VNC server
vncserver :1
```

### 2. Connect via SSH Tunnel

On your local machine:

```bash
ssh -L 5901:localhost:5901 ubuntu@your-ec2-ip
```

### 3. Connect VNC Client

- Download a VNC client (RealVNC, TigerVNC, etc.)
- Connect to `localhost:5901`
- You'll see the Ubuntu desktop

### 4. Run the Scraper

In the VNC session:

```bash
cd /path/to/flux-scrapper
npm run flux
```

Now you can see and interact with the browser directly!

---

## Option 3: Playwright's Built-in Remote Debugging

You can also use Playwright's built-in debugging capabilities:

### Update the code to enable debugging:

In `src/modules/trend-intake.ts`, change the browser launch:

```typescript
browser = await chromium.launch({
  headless: false,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--remote-debugging-port=9222'
  ],
});
```

### Forward the debugging port via SSH:

```bash
ssh -L 9222:localhost:9222 ubuntu@your-ec2-ip
```

### Open Chrome DevTools:

1. Open Chrome on your local machine
2. Go to `chrome://inspect`
3. Click "Configure" and add `localhost:9222`
4. You'll see the remote browser session and can interact with it!

---

## Recommended Approach

**For Production: Use Option 1 (Xvfb)**
- Simplest setup
- No VNC overhead
- Works automatically
- Just run: `npm run flux:server`

**For Debugging: Use Option 2 (VNC) or Option 3 (Chrome DevTools)**
- When you need to see what's happening
- When troubleshooting login/captcha issues

---

## Environment Variables

Create/update `.env` on the EC2 server:

```bash
# MongoDB Configuration
MONGODB_URI=mongodb+srv://your-connection-string
DB_NAME=flux

# TikTok Scraper Configuration
TIKTOK_CREATIVE_CENTER_URL=https://ads.tiktok.com/business/creativecenter/inspiration/popular/
TARGET_COUNTRY=US
TIME_PERIOD=Yesterday

# Job Configuration
JOB_POLL_INTERVAL_MS=30000

# Scraper Settings
TIKTOK_SCRAPER_HEADLESS=false  # Keep browser UI for manual login
USER_AGENT=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36
MANUAL_CAPTCHA_WAIT=45000  # 45 seconds for manual intervention
```

---

## Troubleshooting

### Error: "xvfb-run: command not found"

Install Xvfb:
```bash
sudo apt install -y xvfb
```

### Error: "Looks like you launched a headed browser without having a XServer running"

Use the `flux:server` command instead of `flux`:
```bash
npm run flux:server
```

### Browser doesn't wait long enough for login

Increase `MANUAL_CAPTCHA_WAIT` in `.env`:
```bash
MANUAL_CAPTCHA_WAIT=120000  # 2 minutes
```

### Can't solve captcha on headless server

Use Option 2 (VNC) or Option 3 (Chrome DevTools) to interact with the browser remotely.

---

## Running as a Service

To run the scraper on a schedule using cron:

```bash
# Edit crontab
crontab -e

# Add this line to run every day at 2 AM
0 2 * * * cd /path/to/flux-scrapper && npm run flux:server >> /var/log/flux-scraper.log 2>&1
```

Or use a process manager like PM2:

```bash
# Install PM2
npm install -g pm2

# Run the scraper
pm2 start "npm run flux:server" --name flux-scraper

# Save PM2 configuration
pm2 save
pm2 startup
```
