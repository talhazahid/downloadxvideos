<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);

if (!isset($input['url']) || empty($input['url'])) {
    http_response_code(400);
    echo json_encode(['error' => 'URL is required']);
    exit;
}

$url = filter_var($input['url'], FILTER_SANITIZE_URL);
$quality = $input['quality'] ?? 'best';

if (!filter_var($url, FILTER_VALIDATE_URL)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid URL format']);
    exit;
}

// Enhanced platform-specific download instructions since yt-dlp can't be used
function getDownloadInfo($url, $quality) {
    $hostname = strtolower(parse_url($url, PHP_URL_HOST));
    $downloadId = uniqid('dl_', true);
    
    $instructions = [
        'general' => [
            'This server has shell execution disabled for security reasons.',
            'Direct downloads not possible. Use these alternatives:',
            '1. Upgrade to VPS/dedicated server with Node.js/Python support',
            '2. Install yt-dlp locally: pip install yt-dlp && yt-dlp "' . htmlspecialchars($url) . '"',
            '3. Use browser extensions like Video DownloadHelper'
        ]
    ];
    
    if (strpos($hostname, 'youtube.com') !== false || strpos($hostname, 'youtu.be') !== false) {
        $instructions['youtube'] = [
            'YouTube-specific options:',
            '1. Use https://yt1s.com/ - paste URL and select quality',
            '2. Mobile: Open in YouTube app > Share > Copy link > Use downloader site',
            '3. Browser: Right-click video > Save video as (limited quality)'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['youtube']);
        return [
            'success' => false,
            'message' => 'YouTube download not available on this shared hosting',
            'alternative' => 'Use online tools or local yt-dlp installation',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'YouTube'
        ];
    } elseif (strpos($hostname, 'instagram.com') !== false) {
        $instructions['instagram'] = [
            'Instagram-specific options:',
            '1. Use https://igram.world/ or https://inflact.com/instagram-downloader/',
            '2. Mobile: Save to camera roll (if public post)',
            '3. Screen record as last resort'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['instagram']);
        return [
            'success' => false,
            'message' => 'Instagram download not available on this shared hosting',
            'alternative' => 'Use Instagram-specific downloaders',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'Instagram'
        ];
    } elseif (strpos($hostname, 'facebook.com') !== false || strpos($hostname, 'fb.watch') !== false) {
        $instructions['facebook'] = [
            'Facebook-specific options:',
            '1. Use https://fbdown.net/ - paste video URL',
            '2. Right-click video > Show video URL > Copy and use downloader',
            '3. Mobile: Share > Copy link > Use downloader site'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['facebook']);
        return [
            'success' => false,
            'message' => 'Facebook download not available on this shared hosting',
            'alternative' => 'Use Facebook video downloaders',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'Facebook'
        ];
    } elseif (strpos($hostname, 'tiktok.com') !== false) {
        $instructions['tiktok'] = [
            'TikTok-specific options:',
            '1. Use https://ssstik.io/ or https://musicallydown.com/',
            '2. Mobile: Share > Copy link > Paste in downloader',
            '3. Without watermark: Use advanced options in downloaders'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['tiktok']);
        return [
            'success' => false,
            'message' => 'TikTok download not available on this shared hosting',
            'alternative' => 'Use TikTok download sites',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'TikTok'
        ];
    } elseif (strpos($hostname, 'linkedin.com') !== false) {
        $instructions['linkedin'] = [
            'LinkedIn-specific options:',
            '1. Use https://linkedin-video-downloader.com/',
            '2. Screen capture recommended for private videos',
            '3. Export as MP4 if available in post options'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['linkedin']);
        return [
            'success' => false,
            'message' => 'LinkedIn download not available on this shared hosting',
            'alternative' => 'Use specialized LinkedIn downloaders',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'LinkedIn'
        ];
    } elseif (strpos($hostname, 'reddit.com') !== false) {
        $instructions['reddit'] = [
            'Reddit-specific options:',
            '1. Use https://redditsave.com/ - paste Reddit URL',
            '2. For GIFV: Replace .gifv with .mp4 in URL',
            '3. Mobile: Save video from Reddit app'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['reddit']);
        return [
            'success' => false,
            'message' => 'Reddit download not available on this shared hosting',
            'alternative' => 'Use Reddit video downloaders',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'Reddit'
        ];
    } elseif (strpos($hostname, 'twitter.com') !== false || strpos($hostname, 'x.com') !== false) {
        $instructions['twitter'] = [
            'Twitter/X-specific options:',
            '1. Use https://twdown.net/ or https://ssstwitter.com/',
            '2. Copy tweet URL and paste in downloader',
            '3. For GIFs: Right-click > Save image as'
        ];
        $allInstructions = array_merge($instructions['general'], $instructions['twitter']);
        return [
            'success' => false,
            'message' => 'Twitter/X download not available on this shared hosting',
            'alternative' => 'Use Twitter video downloaders',
            'instructions' => $allInstructions,
            'downloadId' => $downloadId,
            'platform' => 'Twitter/X'
        ];
    }
    
    // Generic fallback
    return [
        'success' => false,
        'message' => 'Direct download not available on shared hosting',
        'alternative' => 'Server limitations prevent yt-dlp execution. Use online alternatives.',
        'instructions' => $instructions['general'],
        'downloadId' => $downloadId,
        'platform' => 'Unknown'
    ];
}

try {
    $result = getDownloadInfo($url, $quality);
    
    if ($result['success'] === false) {
        http_response_code(503); // Service Unavailable
    }
    
    echo json_encode($result);
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Download service error: ' . $e->getMessage()]);
}
?>