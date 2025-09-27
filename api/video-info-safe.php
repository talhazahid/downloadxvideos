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

if (!filter_var($url, FILTER_VALIDATE_URL)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid URL format']);
    exit;
}

// Extract video info using YouTube API (for YouTube) or web scraping (for others)
function getVideoInfo($url) {
    $hostname = parse_url($url, PHP_URL_HOST);
    
    if (strpos($hostname, 'youtube.com') !== false || strpos($hostname, 'youtu.be') !== false) {
        return getYouTubeInfo($url);
    } elseif (strpos($hostname, 'instagram.com') !== false) {
        return getInstagramInfo($url);
    } elseif (strpos($hostname, 'tiktok.com') !== false) {
        return getTikTokInfo($url);
    } else {
        return getGenericInfo($url);
    }
}

function getYouTubeInfo($url) {
    // Extract video ID
    preg_match('/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/', $url, $matches);
    if (!isset($matches[1])) {
        return ['error' => 'Invalid YouTube URL'];
    }
    
    $videoId = $matches[1];
    
    // Get video info using oEmbed (no API key required)
    $oembedUrl = "https://www.youtube.com/oembed?url=" . urlencode($url) . "&format=json";
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $oembedUrl);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);
    curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode !== 200 || !$response) {
        return ['error' => 'Could not fetch video information'];
    }
    
    $data = json_decode($response, true);
    if (!$data) {
        return ['error' => 'Invalid response from YouTube'];
    }
    
    return [
        'title' => $data['title'] ?? 'Unknown Title',
        'duration' => 'Unknown', // oEmbed doesn't provide duration
        'thumbnail' => $data['thumbnail_url'] ?? null,
        'uploader' => $data['author_name'] ?? 'Unknown',
        'view_count' => 0, // Not available in oEmbed
        'formats' => [
            ['quality' => '720p', 'format' => 'MP4', 'size' => 'Unknown size', 'format_id' => 'best'],
            ['quality' => '480p', 'format' => 'MP4', 'size' => 'Unknown size', 'format_id' => 'medium'],
            ['quality' => 'Audio Only', 'format' => 'MP3', 'size' => 'Unknown size', 'format_id' => 'audio']
        ],
        'platform' => 'YouTube'
    ];
}

function getInstagramInfo($url) {
    // Enhanced Instagram info - limited without API access
    preg_match('/\/p\/([A-Za-z0-9_-]+)/', $url, $matches);
    $postId = $matches[1] ?? 'unknown';
    
    return [
        'title' => 'Instagram Post #' . $postId,
        'duration' => 'Unknown (typically 15-60 seconds for Reels)',
        'thumbnail' => 'https://via.placeholder.com/200x120/e4405f/white?text=Instagram+Post',
        'uploader' => 'Unknown User',
        'view_count' => 0,
        'formats' => [
            ['quality' => 'HD', 'format' => 'MP4', 'size' => '1-10 MB', 'format_id' => 'best'],
            ['quality' => 'SD', 'format' => 'MP4', 'size' => '0.5-5 MB', 'format_id' => 'medium'],
            ['quality' => 'Audio Only', 'format' => 'MP3', 'size' => '0.5-2 MB', 'format_id' => 'audio']
        ],
        'platform' => 'Instagram',
        'limitations' => 'Full metadata requires Instagram API access. Use download-safe.php for platform-specific instructions.'
    ];
}

function getTikTokInfo($url) {
    // Enhanced TikTok info - extract from URL
    preg_match('/video\/(\d+)/', $url, $matches);
    $videoId = $matches[1] ?? 'unknown';
    
    return [
        'title' => 'TikTok Video #' . $videoId,
        'duration' => 'Unknown (typically 15-60 seconds)',
        'thumbnail' => 'https://via.placeholder.com/200x120/000000/white?text=TikTok+Video',
        'uploader' => 'Unknown Creator',
        'view_count' => 0,
        'formats' => [
            ['quality' => 'HD (1080x1920)', 'format' => 'MP4', 'size' => '2-20 MB', 'format_id' => 'best'],
            ['quality' => 'SD', 'format' => 'MP4', 'size' => '1-10 MB', 'format_id' => 'medium'],
            ['quality' => 'Audio Only', 'format' => 'MP3', 'size' => '0.5-3 MB', 'format_id' => 'audio']
        ],
        'platform' => 'TikTok',
        'limitations' => 'Full metadata requires TikTok API. Check download-safe.php for download alternatives.'
    ];
}

function getGenericInfo($url) {
    $hostname = strtolower(parse_url($url, PHP_URL_HOST));
    $platform = 'Unknown';
    
    if (strpos($hostname, 'facebook.com') !== false || strpos($hostname, 'fb.watch') !== false) {
        $platform = 'Facebook';
        $videoId = basename(parse_url($url, PHP_URL_PATH));
        return [
            'title' => 'Facebook Video ' . $videoId,
            'duration' => 'Unknown (typically 10s-10min)',
            'thumbnail' => 'https://via.placeholder.com/200x120/1877f2/white?text=Facebook+Video',
            'uploader' => 'Unknown Page/User',
            'view_count' => 0,
            'formats' => [
                ['quality' => 'HD', 'format' => 'MP4', 'size' => '5-50 MB', 'format_id' => 'best'],
                ['quality' => 'SD', 'format' => 'MP4', 'size' => '2-20 MB', 'format_id' => 'medium'],
                ['quality' => 'Audio Only', 'format' => 'MP3', 'size' => '1-5 MB', 'format_id' => 'audio']
            ],
            'platform' => 'Facebook',
            'limitations' => 'Facebook videos require specific downloaders. See download-safe.php for instructions.'
        ];
    } elseif (strpos($hostname, 'linkedin.com') !== false) {
        $platform = 'LinkedIn';
        return [
            'title' => 'LinkedIn Video Post',
            'duration' => 'Unknown (typically 30s-3min)',
            'thumbnail' => 'https://via.placeholder.com/200x120/0077b5/white?text=LinkedIn+Video',
            'uploader' => 'Unknown Professional',
            'view_count' => 0,
            'formats' => [
                ['quality' => 'HD', 'format' => 'MP4', 'size' => '5-30 MB', 'format_id' => 'best'],
                ['quality' => 'SD', 'format' => 'MP4', 'size' => '2-15 MB', 'format_id' => 'medium']
            ],
            'platform' => 'LinkedIn',
            'limitations' => 'LinkedIn videos often require login. Use specialized tools via download-safe.php.'
        ];
    } elseif (strpos($hostname, 'reddit.com') !== false) {
        $platform = 'Reddit';
        preg_match('/\/r\/[^\/]+\/comments\/([^\/]+)/', $url, $matches);
        $postId = $matches[1] ?? 'unknown';
        return [
            'title' => 'Reddit Post ' . $postId,
            'duration' => 'Unknown',
            'thumbnail' => 'https://via.placeholder.com/200x120/ff4500/white?text=Reddit+Video',
            'uploader' => 'Unknown Redditor',
            'view_count' => 0,
            'formats' => [
                ['quality' => 'HD', 'format' => 'MP4', 'size' => '1-20 MB', 'format_id' => 'best'],
                ['quality' => 'SD', 'format' => 'MP4', 'size' => '0.5-10 MB', 'format_id' => 'medium'],
                ['quality' => 'GIF', 'format' => 'GIF', 'size' => '1-5 MB', 'format_id' => 'gif']
            ],
            'platform' => 'Reddit',
            'limitations' => 'Reddit videos hosted on v.redd.it. Check download-safe.php for subreddit-specific tips.'
        ];
    } elseif (strpos($hostname, 'twitter.com') !== false || strpos($hostname, 'x.com') !== false) {
        $platform = 'Twitter/X';
        preg_match('/status\/(\d+)/', $url, $matches);
        $tweetId = $matches[1] ?? 'unknown';
        return [
            'title' => 'Twitter Post ' . $tweetId,
            'duration' => 'Unknown (typically <140s)',
            'thumbnail' => 'https://via.placeholder.com/200x120/1da1f2/white?text=Twitter+Video',
            'uploader' => 'Unknown User',
            'view_count' => 0,
            'formats' => [
                ['quality' => 'HD', 'format' => 'MP4', 'size' => '1-15 MB', 'format_id' => 'best'],
                ['quality' => 'SD', 'format' => 'MP4', 'size' => '0.5-8 MB', 'format_id' => 'medium'],
                ['quality' => 'Audio Only', 'format' => 'MP3', 'size' => '0.2-2 MB', 'format_id' => 'audio']
            ],
            'platform' => 'Twitter/X',
            'limitations' => 'Twitter videos up to 140s. Use download-safe.php for tweet-specific downloaders.'
        ];
    }
    
    // True generic fallback
    return [
        'title' => $platform . ' Video',
        'duration' => 'Unknown',
        'thumbnail' => 'https://via.placeholder.com/200x120/667eea/white?text=' . urlencode($platform),
        'uploader' => 'Unknown',
        'view_count' => 0,
        'formats' => [
            ['quality' => 'Original', 'format' => 'MP4', 'size' => 'Unknown size', 'format_id' => 'best']
        ],
        'platform' => $platform,
        'limitations' => 'Platform not fully supported in safe mode. Refer to download-safe.php for alternatives.'
    ];
}

try {
    $videoInfo = getVideoInfo($url);
    
    // Add safe mode indicator
    $videoInfo['safeMode'] = true;
    $videoInfo['fullInfoNote'] = 'This is safe mode (shared hosting). For full metadata and direct downloads, use Node.js backend on VPS/Docker.';
    
    echo json_encode($videoInfo);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'error' => 'Failed to get video information in safe mode: ' . $e->getMessage(),
        'safeMode' => true,
        'suggestion' => 'Consider deploying with Node.js for full yt-dlp support.'
    ]);
}
?>