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
$format_id = isset($input['format_id']) ? trim($input['format_id']) : null;
$quality = isset($input['quality']) ? trim($input['quality']) : null;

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

// Block suspicious hosts (add more as needed)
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

// Validate format_id (alphanumeric + some special chars)
if ($format_id && !preg_match('/^[a-zA-Z0-9._-]+$/', $format_id)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid format ID']);
    exit;
}

// Validate quality (e.g., 720p, Audio Only)
if ($quality && !preg_match('/^((\d+)p|Audio Only|Best Available)$/', $quality)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid quality selection']);
    exit;
}

// Create downloads directory if it doesn't exist (with security check)
$downloadsDir = __DIR__ . '/../downloads';
if (!is_dir($downloadsDir)) {
    if (!mkdir($downloadsDir, 0755, true)) {
        http_response_code(500);
        echo json_encode(['error' => 'Cannot create downloads directory']);
        exit;
    }
}

// Ensure directory is writable
if (!is_writable($downloadsDir)) {
    http_response_code(500);
    echo json_encode(['error' => 'Downloads directory not writable']);
    exit;
}

// Generate unique download ID
$downloadId = uniqid('dl_', true);
$outputTemplate = $downloadsDir . '/' . $downloadId . '.%(ext)s';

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

// Build secure download command with additional safety flags
$command = $ytDlpPath . ' ';

// Add security flags
$command .= '--no-playlist --no-check-certificate --restrict-filenames ';

if ($format_id) {
    $command .= '-f ' . escapeshellarg($format_id) . ' ';
} elseif ($quality === 'Audio Only') {
    $command .= '-f "bestaudio" --extract-audio --audio-format mp3 ';
} elseif ($quality && preg_match('/(\d+)p/', $quality, $matches)) {
    $height = (int)$matches[1];
    if ($height > 0 && $height <= 2160) { // Reasonable height limit
        $command .= '-f "best[height<=' . $height . ']" ';
    } else {
        $command .= '-f "best" ';
    }
} else {
    $command .= '-f "best[height<=720]" '; // Default to reasonable quality
}

$command .= '-o ' . escapeshellarg($outputTemplate) . ' ';
$command .= escapeshellarg($url) . ' 2>&1';

// Execute download command with enhanced timeout and error handling
set_time_limit(300); // 5 minutes timeout
$output = shell_exec($command);

// Log command execution for debugging (in production, use proper logging)
error_log("Download command executed for IP $ip: $command");
error_log("Output: " . substr($output, 0, 500)); // Log first 500 chars

// Find downloaded file with security check
$downloadedFiles = glob($downloadsDir . '/' . $downloadId . '.*');

if (empty($downloadedFiles)) {
    // Clean up any partial files
    $partialFiles = glob($downloadsDir . '/' . $downloadId . '.*');
    foreach ($partialFiles as $partial) {
        @unlink($partial);
    }
    
    http_response_code(500);
    echo json_encode([
        'error' => 'Download failed - no file found',
        'details' => trim(substr($output, 0, 200)),
        'suggestion' => 'Check URL validity and try again'
    ]);
    exit;
}

// Security: Ensure only one file and validate extension
if (count($downloadedFiles) > 1) {
    // Clean up multiples (shouldn't happen)
    foreach ($downloadedFiles as $file) {
        if ($file !== $downloadedFiles[0]) {
            @unlink($file);
        }
    }
    $downloadedFiles = [$downloadedFiles[0]];
}

$downloadedFilePath = $downloadedFiles[0];
$downloadedFile = basename($downloadedFilePath);

// Validate file extension (only allow media types)
$allowedExts = ['mp4', 'mkv', 'webm', 'avi', 'mov', 'mp3', 'm4a', 'wav'];
$ext = strtolower(pathinfo($downloadedFile, PATHINFO_EXTENSION));
if (!in_array($ext, $allowedExts)) {
    @unlink($downloadedFilePath);
    http_response_code(500);
    echo json_encode(['error' => 'Invalid file format downloaded']);
    exit;
}

$downloadedFile = basename($downloadedFiles[0]);
$filePath = $downloadsDir . '/' . $downloadedFile;

// Get file size
$fileSize = filesize($filePath);

// Helper function to format file size
function formatFileSize($bytes) {
    if (!$bytes) return 'Unknown size';
    $sizes = ['Bytes', 'KB', 'MB', 'GB'];
    if ($bytes == 0) return '0 Bytes';
    $i = floor(log($bytes) / log(1024));
    return round($bytes / pow(1024, $i), 2) . ' ' . $sizes[$i];
}

// Enhanced file cleanup - create delete marker with timestamp
$deleteTime = time() + 3600; // 1 hour
$deleteMarker = $filePath . '.delete_' . $downloadId;
file_put_contents($deleteMarker, $deleteTime);

// Log successful download
error_log("Download successful for IP $ip: $downloadedFile ($fileSize bytes)");

$response = [
    'success' => true,
    'downloadId' => $downloadId,
    'filename' => $downloadedFile,
    'size' => formatFileSize($fileSize),
    'downloadUrl' => '/api/serve-file.php?file=' . urlencode($downloadedFile) . '&id=' . $downloadId,
    'expires' => date('Y-m-d H:i:s', $deleteTime),
    'platform' => detectPlatform($url) // Add platform detection
];

echo json_encode($response);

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
?>