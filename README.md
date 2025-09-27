# Video Downloader

A full-stack web application for downloading videos from YouTube, Instagram, Facebook, TikTok, LinkedIn, Reddit, and Twitter/X. Built with Vue.js frontend and Node.js backend using yt-dlp.

## Features

- 🎥 Download videos from multiple platforms
- 📱 Responsive modern UI
- 🎛️ Multiple quality options (1080p, 720p, 480p, audio-only)
- ⚡ Fast video information extraction
- 🔒 Rate limiting and security features
- 🐳 Docker support
- ☁️ Vercel deployment ready

## Quick Start

### Local Development

1. **Clone and setup:**
```bash
cd download-videos
npm install
```

2. **Install yt-dlp (Required):**
```bash
# On macOS/Linux
pip3 install yt-dlp

# On Windows
pip install yt-dlp

# Or using conda
conda install -c conda-forge yt-dlp
```

3. **Start the server:**
```bash
npm start
# or for development with auto-restart
npm run dev
```

4. **Open your browser:**
Go to `http://localhost:3000`

### Verify Setup

Visit `http://localhost:3000/api/check-setup` to ensure yt-dlp is properly installed.

## Deployment Options

### Option 1: VPS/Cloud Server (Recommended)

**Requirements:**
- Ubuntu/Debian/CentOS server
- Node.js 16+
- Python 3.6+
- Nginx (optional, for reverse proxy)

**Steps:**

1. **Server Setup:**
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install Python and pip
sudo apt install python3 python3-pip -y

# Install yt-dlp
pip3 install yt-dlp
```

2. **Deploy App:**
```bash
# Clone your code
git clone <your-repo-url>
cd download-videos

# Install dependencies
npm install --production

# Start with PM2 (process manager)
npm install -g pm2
pm2 start server.js --name "video-downloader"
pm2 startup
pm2 save
```

3. **Setup Nginx (Optional):**
```bash
sudo apt install nginx -y

# Create nginx config
sudo nano /etc/nginx/sites-available/video-downloader
```

Add this configuration:
```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
# Enable site
sudo ln -s /etc/nginx/sites-available/video-downloader /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### Option 2: Docker Deployment

```bash
# Build and run with Docker
docker build -t video-downloader .
docker run -p 3000:3000 video-downloader

# Or use Docker Compose
docker-compose up -d
```

### Option 3: Railway

1. Fork this repository
2. Connect to [Railway](https://railway.app)
3. Add these environment variables:
   - `PORT=3000`
   - `NODE_ENV=production`
4. Deploy automatically

### Option 4: Heroku

1. **Install Heroku CLI and login**
2. **Create app:**
```bash
heroku create your-app-name
```

3. **Add buildpacks:**
```bash
heroku buildpacks:add heroku/python
heroku buildpacks:add heroku/nodejs
```

4. **Deploy:**
```bash
git push heroku main
```

### Option 5: DigitalOcean App Platform

1. Fork this repository
2. Create new app on DigitalOcean
3. Connect your GitHub repo
4. Add environment variables if needed
5. Deploy

## Environment Variables

Create a `.env` file (optional):

```env
PORT=3000
NODE_ENV=production
```

## API Endpoints

- `GET /api/health` - Health check
- `GET /api/check-setup` - Verify yt-dlp installation
- `POST /api/video/info` - Get video information
- `POST /api/video/download` - Download video
- `GET /api/download/:id/:filename` - Serve downloaded files

## Supported Platforms

- ✅ YouTube (youtube.com, youtu.be)
- ✅ Instagram (instagram.com)
- ✅ Facebook (facebook.com, fb.watch)
- ✅ TikTok (tiktok.com)
- ✅ LinkedIn (linkedin.com)
- ✅ Reddit (reddit.com)
- ✅ Twitter/X (twitter.com, x.com)

## Troubleshooting

### Common Issues

1. **"yt-dlp not installed" error:**
   - Install yt-dlp: `pip3 install yt-dlp`
   - Verify installation: `yt-dlp --version`

2. **Port already in use:**
   - Change PORT in `.env` file
   - Kill existing process: `lsof -ti:3000 | xargs kill -9`

3. **Permission errors on Linux:**
   - Run with proper permissions: `sudo npm start`
   - Or change file ownership: `sudo chown -R $USER:$USER .`

4. **Downloads not working:**
   - Check server logs
   - Verify yt-dlp supports the platform
   - Update yt-dlp: `pip3 install --upgrade yt-dlp`

### Performance Tips

- Use reverse proxy (Nginx) for production
- Enable gzip compression
- Set up CDN for static files
- Monitor disk space (downloads are auto-cleaned after 1 hour)

## Security Considerations

- Rate limiting is enabled (100 requests per 15 minutes per IP)
- File cleanup prevents disk space issues
- CORS is configured for production use
- Input validation prevents malicious URLs

## License

MIT License - feel free to use for personal or commercial projects.

## Contributing

1. Fork the repository
2. Create feature branch
3. Make changes
4. Test thoroughly
5. Submit pull request

## Support

If you encounter issues:
1. Check the troubleshooting section
2. Verify yt-dlp installation
3. Check server logs
4. Create an issue with detailed error information