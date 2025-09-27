#!/usr/bin/env python3
"""
Enhanced Video Downloader Script for PHP/Node.js integration
Improved error logging, input validation, and security
"""

import sys
import json
import os
import subprocess
import logging
from urllib.parse import urlparse, urlparse
import time
import argparse
from pathlib import Path
import shutil

# Configure logging
def setup_logging(log_dir='/var/log/video_downloader', log_level=logging.INFO):
    """Setup structured logging"""
    os.makedirs(log_dir, exist_ok=True)
    log_file = os.path.join(log_dir, 'video_downloader.log')
    
    logging.basicConfig(
        level=log_level,
        format='%(asctime)s - %(levelname)s - %(message)s',
        handlers=[
            logging.FileHandler(log_file),
            logging.StreamHandler(sys.stdout)
        ]
    )
    return logging.getLogger(__name__)

logger = setup_logging()

def validate_url(url):
    """Validate URL format and safety"""
    try:
        parsed = urlparse(url)
        if not parsed.scheme or not parsed.netloc:
            raise ValueError("Invalid URL: missing scheme or host")
        
        if parsed.scheme not in ['http', 'https']:
            raise ValueError("URL must use http or https")
        
        # Block local addresses
        blocked = ['localhost', '127.0.0.1', '0.0.0.0', '::1']
        if parsed.netloc.lower() in blocked:
            raise ValueError("Localhost URLs not allowed")
        
        # Basic length check
        if len(url) > 2000:
            raise ValueError("URL too long")
        
        return True
    except Exception as e:
        logger.error(f"URL validation failed: {str(e)}")
        return False

def check_yt_dlp():
    """Check if yt-dlp is available and get version"""
    try:
        cmd = [sys.executable, '-m', 'yt_dlp', '--version']
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
        if result.returncode == 0:
            version = result.stdout.strip()
            if version:
                logger.info(f"yt-dlp version: {version}")
                return True, version
        return False, None
    except Exception as e:
        logger.error(f"yt-dlp check failed: {str(e)}")
        return False, None

def get_video_info(url, max_timeout=90):
    """Get video information using yt-dlp with enhanced validation"""
    if not validate_url(url):
        return {'error': 'Invalid URL format'}
    
    yt_dlp_available, version = check_yt_dlp()
    if not yt_dlp_available:
        return {'error': 'yt-dlp not installed. Run: pip install yt-dlp'}
    
    try:
        # Enhanced command with safety flags
        cmd = [
            sys.executable, '-m', 'yt_dlp',
            '--dump-json',
            '--no-playlist',
            '--no-check-certificate',
            '--restrict-filenames',
            '--no-warnings',
            url
        ]
        
        logger.info(f"Extracting info for URL: {url[:100]}...")
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=max_timeout)
        
        if result.returncode != 0:
            error_msg = result.stderr.strip() if result.stderr else 'Unknown error'
            logger.error(f"yt-dlp info error (code {result.returncode}): {error_msg}")
            return {
                'error': f'Failed to extract video info: {error_msg[:200]}',
                'return_code': result.returncode
            }
        
        # Parse JSON output
        lines = result.stdout.strip().split('\n')
        for line in lines:
            line = line.strip()
            if line.startswith('{'):
                try:
                    info = json.loads(line)
                    formatted = format_video_info(info, url)
                    formatted['yt_dlp_version'] = version
                    logger.info(f"Successfully extracted info for: {formatted.get('title', 'Unknown')[:50]}")
                    return formatted
                except json.JSONDecodeError as e:
                    logger.warning(f"JSON parse error: {str(e)}")
                    continue
        
        logger.warning("No valid JSON found in yt-dlp output")
        return {'error': 'Could not parse video information from yt-dlp'}
        
    except subprocess.TimeoutExpired:
        logger.error("yt-dlp info extraction timed out")
        return {'error': f'Info extraction timed out after {max_timeout}s'}
    except Exception as e:
        logger.error(f"Unexpected error in get_video_info: {str(e)}", exc_info=True)
        return {'error': f'Unexpected error: {str(e)}'}

def format_video_info(info, url):
    """Format video info for frontend with enhanced details"""
    def format_duration(seconds):
        if not seconds or seconds <= 0:
            return 'Unknown'
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        if hours > 0:
            return f"{hours}:{minutes:02d}:{secs:02d}"
        return f"{minutes}:{secs:02d}"
    
    def format_filesize(size):
        if not size or size <= 0:
            return 'Unknown size'
        size = int(size)
        for unit in ['B', 'KB', 'MB', 'GB']:
            if size < 1024:
                return f"{size:.1f} {unit}"
            size /= 1024
        return f"{size:.1f} TB"
    
    def detect_platform(url):
        hostname = urlparse(url).hostname.lower()
        if 'youtube.com' in hostname or 'youtu.be' in hostname:
            return 'YouTube'
        elif 'instagram.com' in hostname:
            return 'Instagram'
        elif 'facebook.com' in hostname or 'fb.watch' in hostname:
            return 'Facebook'
        elif 'tiktok.com' in hostname:
            return 'TikTok'
        elif 'linkedin.com' in hostname:
            return 'LinkedIn'
        elif 'reddit.com' in hostname:
            return 'Reddit'
        elif 'twitter.com' in hostname or 'x.com' in hostname:
            return 'Twitter/X'
        return 'Unknown'
    
    # Enhanced format extraction
    formats = []
    if 'formats' in info and info['formats']:
        # Video formats (prefer MP4)
        video_formats = [
            f for f in info['formats']
            if f.get('vcodec', 'none') != 'none' and
               f.get('acodec', 'none') != 'none' and
               f.get('ext') in ['mp4', 'webm', 'mkv']
        ]
        
        # Audio formats
        audio_formats = [
            f for f in info['formats']
            if f.get('vcodec', 'none') == 'none' and
               f.get('acodec', 'none') != 'none'
        ]
        
        # Prioritize qualities
        qualities = [1080, 720, 480, 360, 240]
        for quality in qualities:
            for fmt in video_formats:
                height = fmt.get('height')
                format_note = str(fmt.get('format_note', '')).lower()
                if (height == quality or
                    str(quality) in format_note or
                    (quality == 240 and 'low' in format_note)):
                    formats.append({
                        'quality': f'{quality}p',
                        'format': fmt.get('ext', 'MP4').upper(),
                        'size': format_filesize(fmt.get('filesize') or fmt.get('filesize_approx', 0)),
                        'format_id': fmt.get('format_id'),
                        'height': height,
                        'fps': fmt.get('fps')
                    })
                    break
        
        # Best audio
        if audio_formats:
            best_audio = max(audio_formats, key=lambda f: f.get('abr', 0) or 0)
            formats.append({
                'quality': 'Audio Only',
                'format': best_audio.get('ext', 'M4A').upper(),
                'size': format_filesize(best_audio.get('filesize') or best_audio.get('filesize_approx', 0)),
                'format_id': best_audio.get('format_id'),
                'abr': best_audio.get('abr', 'Unknown')
            })
        
        # Fallback best
        if not formats:
            best = max(info['formats'], key=lambda f: (f.get('filesize_approx', 0), f.get('height', 0)))
            formats.append({
                'quality': f"{best.get('height', 720)}p" if best.get('height') else 'Best Available',
                'format': best.get('ext', 'MP4').upper(),
                'size': format_filesize(best.get('filesize') or best.get('filesize_approx', 0)),
                'format_id': best.get('format_id')
            })
    
    # Sanitize title and uploader
    title = info.get('title', 'Unknown Title')
    uploader = info.get('uploader', 'Unknown')
    
    # Limit length for safety
    if len(title) > 200:
        title = title[:197] + '...'
    if len(uploader) > 100:
        uploader = uploader[:97] + '...'
    
    result = {
        'title': title,
        'duration': format_duration(info.get('duration')),
        'thumbnail': info.get('thumbnail') or next((t.get('url') for t in info.get('thumbnails', []) if t.get('url')), None),
        'uploader': uploader,
        'view_count': int(info.get('view_count', 0)),
        'formats': formats,
        'platform': detect_platform(url),
        'id': info.get('id'),
        'duration_seconds': info.get('duration'),
        'filesize_approx': info.get('filesize_approx'),
        'extract_timestamp': time.time()
    }
    
    logger.debug(f"Formatted info: {len(formats)} formats for {result['platform']}")
    return result

def validate_download_params(url, format_id, quality, output_dir):
    """Validate download parameters"""
    if not validate_url(url):
        return False, 'Invalid URL'
    
    if format_id and not isinstance(format_id, str):
        return False, 'Invalid format_id'
    
    if quality and quality not in ['Audio Only'] and not (isinstance(quality, str) and quality.endswith('p')):
        return False, 'Invalid quality'
    
    # Validate output_dir
    output_path = Path(output_dir)
    if not output_path.exists():
        try:
            output_path.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            return False, f'Cannot create output directory: {str(e)}'
    
    if not os.access(str(output_path), os.W_OK):
        return False, 'Output directory not writable'
    
    return True, None

def download_video(url, format_id=None, quality=None, output_dir='/tmp', max_timeout=600):
    """Download video using yt-dlp with enhanced safety and logging"""
    valid, error = validate_download_params(url, format_id, quality, output_dir)
    if not valid:
        logger.error(f"Download validation failed: {error}")
        return {'error': error}
    
    yt_dlp_available, version = check_yt_dlp()
    if not yt_dlp_available:
        return {'error': 'yt-dlp not installed. Run: pip install yt-dlp'}
    
    try:
        download_id = f"dl_{int(time.time())}_{os.getpid()}_{hash(url) % 10000}"
        output_template = os.path.join(output_dir, f"{download_id}.%(ext)s")
        
        cmd = [sys.executable, '-m', 'yt_dlp']
        
        # Security flags
        cmd.extend([
            '--no-playlist',
            '--no-check-certificate',
            '--restrict-filenames',
            '--no-warnings',
            '--concurrent-fragments', '1'  # Prevent too many connections
        ])
        
        # Format selection
        if format_id:
            if not isinstance(format_id, str) or len(format_id) > 50:
                return {'error': 'Invalid format_id length'}
            cmd.extend(['-f', format_id])
        elif quality == 'Audio Only':
            cmd.extend(['-f', 'bestaudio', '--extract-audio', '--audio-format', 'mp3'])
        elif quality and quality.endswith('p'):
            height = int(quality[:-1])
            if 144 <= height <= 2160:
                cmd.extend(['-f', f'best[height<={height}]'])
            else:
                cmd.extend(['-f', 'best[height<=720]'])
        else:
            cmd.extend(['-f', 'best[height<=720]'])  # Reasonable default
        
        cmd.extend(['-o', output_template, url])
        
        logger.info(f"Starting download for URL: {url[:100]}... (ID: {download_id})")
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=max_timeout)
        
        if result.returncode != 0:
            error_msg = result.stderr.strip() if result.stderr else 'Unknown download error'
            logger.error(f"Download failed (code {result.returncode}): {error_msg[:300]}")
            
            # Cleanup partial files
            partial_files = [f for f in os.listdir(output_dir) if f.startswith(download_id)]
            for partial in partial_files:
                try:
                    os.unlink(os.path.join(output_dir, partial))
                except:
                    pass
            
            return {
                'error': f'Download failed: {error_msg[:200]}',
                'return_code': result.returncode,
                'partial_cleanup': len(partial_files)
            }
        
        # Find downloaded file
        downloaded_files = [f for f in os.listdir(output_dir) if f.startswith(download_id)]
        
        if not downloaded_files:
            logger.warning(f"No downloaded file found for ID: {download_id}")
            return {'error': 'Download completed but file not found - check logs'}
        
        # Take the first (should be only one)
        filename = downloaded_files[0]
        filepath = os.path.join(output_dir, filename)
        
        # Validate file
        if not os.path.isfile(filepath):
            return {'error': 'Downloaded path is not a file'}
        
        file_size = os.path.getsize(filepath)
        if file_size == 0:
            os.unlink(filepath)
            return {'error': 'Downloaded empty file'}
        
        # Validate extension
        ext = Path(filename).suffix.lower().lstrip('.')
        allowed_exts = ['mp4', 'webm', 'mkv', 'avi', 'mov', 'mp3', 'm4a', 'wav', 'flac']
        if ext not in allowed_exts:
            logger.warning(f"Unexpected file extension: {ext}")
            os.unlink(filepath)
            return {'error': f'Unexpected file type: {ext}'}
        
        logger.info(f"Download successful: {filename} ({format_filesize(file_size)})")
        
        result = {
            'success': True,
            'downloadId': download_id,
            'filename': filename,
            'size_bytes': file_size,
            'size': format_filesize(file_size),
            'path': filepath,
            'extension': ext,
            'yt_dlp_version': version,
            'download_timestamp': time.time()
        }
        
        # Schedule cleanup (simple marker - use cron for production)
        cleanup_marker = filepath + f'.cleanup_{download_id}'
        with open(cleanup_marker, 'w') as f:
            f.write(str(time.time() + 3600))  # 1 hour
        
        return result
        
    except subprocess.TimeoutExpired:
        logger.error(f"Download timed out after {max_timeout}s")
        # Cleanup partials
        partial_files = [f for f in os.listdir(output_dir) if f.startswith(download_id)] if os.path.exists(output_dir) else []
        for partial in partial_files:
            try:
                os.unlink(os.path.join(output_dir, partial))
            except:
                pass
        return {'error': f'Download timed out after {max_timeout}s', 'partials_cleaned': len(partial_files)}
    except Exception as e:
        logger.error(f"Unexpected download error: {str(e)}", exc_info=True)
        # Cleanup
        partial_files = [f for f in os.listdir(output_dir) if f.startswith(download_id)] if os.path.exists(output_dir) else []
        for partial in partial_files:
            try:
                os.unlink(os.path.join(output_dir, partial))
            except:
                pass
        return {'error': f'Download error: {str(e)}', 'partials_cleaned': len(partial_files)}

def format_filesize(size_bytes):
    """Helper for file size formatting"""
    if not size_bytes or size_bytes <= 0:
        return 'Unknown size'
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size_bytes < 1024:
            return f"{size_bytes:.1f} {unit}"
        size_bytes /= 1024
    return f"{size_bytes:.1f} TB"

def main():
    """Enhanced CLI with argparse for better integration"""
    parser = argparse.ArgumentParser(description='Video Downloader using yt-dlp')
    subparsers = parser.add_subparsers(dest='command', help='Available commands')
    
    # Info command
    info_parser = subparsers.add_parser('info', help='Get video information')
    info_parser.add_argument('url', help='Video URL')
    info_parser.add_argument('--timeout', type=int, default=90, help='Timeout in seconds')
    
    # Download command
    download_parser = subparsers.add_parser('download', help='Download video')
    download_parser.add_argument('url', help='Video URL')
    download_parser.add_argument('--format-id', '-f', help='Specific format ID')
    download_parser.add_argument('--quality', '-q', help='Quality (e.g., 720p, Audio Only)')
    download_parser.add_argument('--output-dir', '-o', default='/tmp', help='Output directory')
    download_parser.add_argument('--timeout', type=int, default=600, help='Download timeout in seconds')
    download_parser.add_argument('--log-level', default='INFO', choices=['DEBUG', 'INFO', 'WARNING', 'ERROR'],
                                help='Logging level')
    
    # Version command
    subparsers.add_parser('version', help='Show yt-dlp version')
    
    args = parser.parse_args()
    
    if args.log_level:
        logger.setLevel(getattr(logging, args.log_level))
    
    if not args.command:
        parser.print_help()
        sys.exit(1)
    
    try:
        if args.command == 'info':
            result = get_video_info(args.url, args.timeout)
            print(json.dumps(result, indent=2))
        
        elif args.command == 'download':
            result = download_video(
                args.url,
                args.format_id,
                args.quality,
                args.output_dir,
                args.timeout
            )
            print(json.dumps(result, indent=2))
        
        elif args.command == 'version':
            available, version = check_yt_dlp()
            if available:
                print(f"yt-dlp version: {version}")
            else:
                print("yt-dlp not available")
                sys.exit(1)
        
        else:
            parser.print_help()
            sys.exit(1)
            
    except KeyboardInterrupt:
        logger.info("Operation cancelled by user")
        print(json.dumps({'error': 'Operation cancelled'}))
        sys.exit(1)
    except Exception as e:
        logger.error(f"Main execution error: {str(e)}", exc_info=True)
        print(json.dumps({'error': f'Script error: {str(e)}'}))
        sys.exit(1)

if __name__ == '__main__':
    main()