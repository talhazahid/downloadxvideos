<?php
// Enhanced security headers
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Requested-With');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('X-XSS-Protection: 1; mode=block');

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// Rate limiting - simple IP-based (100 requests per 15 min)
$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
$rateLimitFile = __DIR__ . '/../rate_limit.json';
$windowMs = 15 * 60 * 1000; // 15 minutes
$maxRequests = 100;

function checkRateLimit($ip, $file, $window, $max) {
    if (!file_exists($file)) {
        file_put_contents($file, json_encode([]));
        return true;
    }
    
    $data = json_decode(file_get_contents($file), true) ?: [];
    $now = time() * 1000;
    $ipData = $data[$ip] ?? [];
    
    // Clean old entries
    $ipData = array_filter($ipData, function($timestamp) use ($now, $window) {
        return ($now - $timestamp) < $window;
    });
    
    if (count($ipData) >= $max) {
        return false;
    }
    
    $ipData[] = $now;
    $data[$ip] = $ipData;
    file_put_contents($file, json_encode($data));
    return true;
}

if (!checkRateLimit($ip, $rateLimitFile, $windowMs, $maxRequests)) {
    http_response_code(429);
    echo json_encode(['error' => 'Too many requests. Please wait 15 minutes.']);
    exit;
}

// Only allow POST requests
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

// Get JSON input with size limit
$input = json_decode(file_get_contents('php://input'), true);
if (json_last_error() !== JSON_ERROR_NONE) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid JSON input']);
    exit;
}

if (!isset($input['url']) || empty(trim($input['url']))) {
    http_response_code(400);
    echo json_encode(['error' => 'URL is required']);
    exit;
}

// Enhanced URL validation
$url = trim($input['url']);

// Validate URL scheme and host
$parsedUrl = parse_url($url);
if (!$parsedUrl || !in_array($parsedUrl['scheme'] ?? '', ['http', 'https'])) {
    http_response_code(400);
    echo json_encode(['error' => 'URL must be HTTP or HTTPS']);
    exit;
}

if (empty($parsedUrl['host'])) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid URL - no host specified']);
    exit;
}

// Block suspicious hosts
$blockedHosts = ['localhost', '127.0.0.1', '0.0.0.0'];
if (in_array(strtolower($parsedUrl['host']), $blockedHosts)) {
    http_response_code(400);
    echo json_encode(['error' => 'Localhost URLs not allowed']);
    exit;
}

// Sanitize and validate URL
$url = filter_var($url, FILTER_SANITIZE_URL);
if (!$url || !filter_var($url, FILTER_VALIDATE_URL)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid URL format']);
    exit;
}

// Enhanced yt-dlp check with version validation
$ytDlpPath = exec('which yt-dlp 2>/dev/null');
if (empty($ytDlpPath)) {
    $ytDlpPath = 'python3 -m yt_dlp';
    $testCommand = "$ytDlpPath --version 2>/dev/null";
    $testResult = trim(exec($testCommand));
    
    if (empty($testResult) || !preg_match('/^\d+\.\d+\.\d+/', $testResult)) {
        http_response_code(500);
        echo json_encode([
            'error' => 'yt-dlp is not installed or invalid version',
            'install' => 'Run: pip3 install --upgrade yt-dlp'
        ]);
        exit;
    }
} else {
    $ytDlpPath = 'yt-dlp';
    $version = trim(exec("$ytDlpPath --version 2>/dev/null"));
    if (empty($version) || !preg_match('/^\d+\.\d+\.\d+/', $version)) {
        http_response_code(500);
        echo json_encode(['error' => 'yt-dlp version check failed']);
        exit;
    }
}

// Build secure info extraction command
$command = $ytDlpPath . ' --dump-json --no-playlist --no-check-certificate --restrict-filenames ' . escapeshellarg($url) . ' 2>&1';

// Log for debugging
error_log("Video info command for IP $ip: $command");

$output = shell_exec($command);

if (empty($output)) {
    http_response_code(500);
    echo json_encode([
        'error' => 'yt-dlp returned no output',
        'suggestion' => 'Check URL and yt-dlp installation'
    ]);
    exit;
}

if (empty($output)) {
    http_response_code(500);
    echo json_encode(['error' => 'Failed to fetch video information']);
    exit;
}

// Parse the first line of JSON output
$lines = explode("\n", trim($output));
$jsonLine = null;

foreach ($lines as $line) {
    $line = trim($line);
    if (strpos($line, '{') === 0) {
        $jsonLine = $line;
        break;
    }
}

if (!$jsonLine) {
    // Log parsing error
    error_log("Failed to parse JSON for URL: $url - Output: " . substr($output, 0, 200));
    http_response_code(500);
    echo json_encode([
        'error' => 'Could not parse video information',
        'details' => trim(substr($output, 0, 100))
    ]);
    exit;
}

$videoInfo = json_decode($jsonLine, true);

if (!$videoInfo || !is_array($videoInfo)) {
    error_log("Invalid JSON decoded for URL: $url");
    http_response_code(500);
    echo json_encode([
        'error' => 'Invalid video information received from yt-dlp',
        'raw' => substr($jsonLine, 0, 100)
    ]);
    exit;
}

// Helper function to format duration
function formatDuration($seconds) {
    if (!$seconds) return 'Unknown';
    $hours = floor($seconds / 3600);
    $minutes = floor(($seconds % 3600) / 60);
    $secs = floor($seconds % 60);
    
    if ($hours > 0) {
        return sprintf('%d:%02d:%02d', $hours, $minutes, $secs);
    }
    return sprintf('%d:%02d', $minutes, $secs);
}

// Helper function to detect platform
function detectPlatform($url) {
    $hostname = strtolower(parse_url($url, PHP_URL_HOST));
    if (strpos($hostname, 'youtube.com') !== false || strpos($hostname, 'youtu.be') !== false) return 'YouTube';
    if (strpos($hostname, 'instagram.com') !== false) return 'Instagram';
    if (strpos($hostname, 'facebook.com') !== false || strpos($hostname, 'fb.watch') !== false) return 'Facebook';
    if (strpos($hostname, 'tiktok.com') !== false) return 'TikTok';
    if (strpos($hostname, 'linkedin.com') !== false) return 'LinkedIn';
    if (strpos($hostname, 'reddit.com') !== false) return 'Reddit';
    if (strpos($hostname, 'twitter.com') !== false || strpos($hostname, 'x.com') !== false) return 'Twitter/X';
    return 'Unknown';
}

// Helper function to format file size
function formatFileSize($bytes) {
    if (!$bytes) return 'Unknown size';
    $sizes = ['Bytes', 'KB', 'MB', 'GB'];
    if ($bytes == 0) return '0 Bytes';
    $i = floor(log($bytes) / log(1024));
    return round($bytes / pow(1024, $i), 2) . ' ' . $sizes[$i];
}

// Extract formats
function extractFormats($formats) {
    if (!$formats) return [];
    
    $videoFormats = array_filter($formats, function($f) {
        return isset($f['vcodec']) && $f['vcodec'] !== 'none' && 
               isset($f['acodec']) && $f['acodec'] !== 'none' &&
               isset($f['ext']) && $f['ext'] === 'mp4';
    });
    
    $audioFormats = array_filter($formats, function($f) {
        return isset($f['vcodec']) && $f['vcodec'] === 'none' && 
               isset($f['acodec']) && $f['acodec'] !== 'none';
    });
    
    $result = [];
    
    // Add video formats
    $qualities = [1080, 720, 480, 360];
    foreach ($qualities as $quality) {
        foreach ($videoFormats as $format) {
            if ((isset($format['height']) && $format['height'] == $quality) || 
                (isset($format['format_note']) && strpos($format['format_note'], (string)$quality) !== false)) {
                $result[] = [
                    'quality' => $quality . 'p',
                    'format' => strtoupper($format['ext'] ?? 'MP4'),
                    'size' => formatFileSize($format['filesize'] ?? $format['filesize_approx'] ?? null),
                    'format_id' => $format['format_id']
                ];
                break;
            }
        }
    }
    
    // Add best audio format
    if (!empty($audioFormats)) {
        $bestAudio = reset($audioFormats);
        $result[] = [
            'quality' => 'Audio Only',
            'format' => strtoupper($bestAudio['ext'] ?? 'M4A'),
            'size' => formatFileSize($bestAudio['filesize'] ?? $bestAudio['filesize_approx'] ?? null),
            'format_id' => $bestAudio['format_id']
        ];
    }
    
    // If no specific formats found, add best available
    if (empty($result) && !empty($formats)) {
        $best = reset($formats);
        $result[] = [
            'quality' => 'Best Available',
            'format' => strtoupper($best['ext'] ?? 'MP4'),
            'size' => formatFileSize($best['filesize'] ?? $best['filesize_approx'] ?? null),
            'format_id' => $best['format_id']
        ];
    }
    
    return $result;
}

// Format response with additional metadata
$response = [
    'title' => htmlspecialchars($videoInfo['title'] ?? 'Unknown Title', ENT_QUOTES, 'UTF-8'),
    'duration' => formatDuration($videoInfo['duration'] ?? null),
    'thumbnail' => $videoInfo['thumbnail'] ?? ($videoInfo['thumbnails'][0]['url'] ?? null),
    'uploader' => htmlspecialchars($videoInfo['uploader'] ?? 'Unknown', ENT_QUOTES, 'UTF-8'),
    'view_count' => (int)($videoInfo['view_count'] ?? 0),
    'formats' => extractFormats($videoInfo['formats'] ?? []),
    'platform' => detectPlatform($url),
    'id' => $videoInfo['id'] ?? null,
    'upload_date' => $videoInfo['upload_date'] ?? null,
    'extracted_at' => date('Y-m-d H:i:s')
];

// Log successful extraction
error_log("Video info extracted for IP $ip: " . $response['title']);

echo json_encode($response);
?>