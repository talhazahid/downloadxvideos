const axios = require('axios');
const fs = require('fs');
const path = require('path');

const PROXY_SOURCES = [
    { url: 'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt', scheme: 'http' },
    { url: 'https://raw.githubusercontent.com/ShiftyTR/Proxy-List/master/proxy.txt', scheme: 'http' },
    { url: 'https://raw.githubusercontent.com/ClearProxy/checked-proxy-list/main/http/raw/all.txt', scheme: 'http' },
    { url: 'https://raw.githubusercontent.com/VolkanSah/Auto-Proxy-Fetcher/main/proxies.txt', scheme: 'http' },
    { url: 'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt', scheme: 'http' },
    { url: 'https://raw.githubusercontent.com/mmpx12/proxy-list/master/http.txt', scheme: 'http' },
];

const PROXY_FILE = path.join(__dirname, 'proxies.json');
const PROXY_TEST_URL = 'http://httpbin.org/ip';
const PROXY_TEST_TIMEOUT = 10000;
const MIN_WORKING_PROXIES = 5;
const MAX_PROXIES = 50;

let workingProxies = [];
let lastFetchTime = 0;
let isFetching = false;

async function fetchProxiesFromSource(url) {
    try {
        const sourceUrl = typeof url === 'string' ? url : url.url;
        const defaultScheme = (typeof url === 'string' ? 'http' : url.scheme) || 'http';
        const response = await axios.get(sourceUrl, { timeout: 15000 });
        const text = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
        
        const proxies = [];
        const lines = text.split('\n').filter(line => line.trim());
        
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
            
            if (/^(https?|socks4|socks5):\/\/\S+$/i.test(trimmed)) {
                proxies.push(trimmed);
            } else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(trimmed)) {
                proxies.push(`${defaultScheme}://${trimmed}`);
            } else if (/^\[?[a-f0-9:]+\]?:\d+$/i.test(trimmed)) {
                proxies.push(`${defaultScheme}://${trimmed}`);
            } else if (trimmed.includes('@')) {
                proxies.push(`${defaultScheme}://${trimmed}`);
            }
        }
        
        return proxies;
    } catch (error) {
        const sourceUrl = typeof url === 'string' ? url : url.url;
        console.error(`Failed to fetch from ${sourceUrl}: ${error.message}`);
        return [];
    }
}

async function testProxy(proxy) {
    try {
        if (!/^https?:\/\//i.test(proxy)) {
            return { proxy, latency: 99999, working: false };
        }
        const start = Date.now();
        const parsedProxy = parseProxyUrl(proxy);
        if (!parsedProxy) {
            return { proxy, latency: 99999, working: false };
        }
        await axios.get(PROXY_TEST_URL, {
            proxy: parsedProxy,
            timeout: PROXY_TEST_TIMEOUT
        });
        const latency = Date.now() - start;
        return { proxy, latency, working: true };
    } catch {
        return { proxy, latency: 99999, working: false };
    }
}

function parseProxyUrl(proxyUrl) {
    try {
        const url = new URL(proxyUrl);
        const protocol = url.protocol.replace(':', '').toLowerCase();
        if (protocol !== 'http' && protocol !== 'https') {
            return null;
        }
        return {
            host: url.hostname,
            port: parseInt(url.port, 10),
            protocol
        };
    } catch {
        return null;
    }
}

async function fetchAndValidateProxies() {
    if (isFetching) return;
    isFetching = true;
    
    console.log('[ProxyManager] Fetching proxies from multiple sources...');
    
    try {
        const allProxies = new Set();
        const sourceResults = await Promise.all(PROXY_SOURCES.map(source => fetchProxiesFromSource(source)));

        for (const proxies of sourceResults) {
            proxies.forEach(p => allProxies.add(p));
        }
        
        console.log(`[ProxyManager] Found ${allProxies.size} total proxies, validating...`);
        
        const proxyArray = Array.from(allProxies).slice(0, MAX_PROXIES * 2);
        const testResults = await Promise.all(
            proxyArray.slice(0, MAX_PROXIES).map(p => testProxy(p))
        );
        
        const nextWorkingProxies = testResults
            .filter(r => r.working)
            .sort((a, b) => a.latency - b.latency)
            .slice(0, MAX_PROXIES);

        if (nextWorkingProxies.length > 0) {
            workingProxies = nextWorkingProxies;
            const data = {
                proxies: workingProxies.map(p => p.proxy),
                updatedAt: new Date().toISOString()
            };

            fs.writeFileSync(PROXY_FILE, JSON.stringify(data, null, 2));
            lastFetchTime = Date.now();
        } else {
            console.warn('[ProxyManager] No working proxies found in this refresh; keeping existing proxy pool');
        }
        
        console.log(`[ProxyManager] Found ${nextWorkingProxies.length} working proxies`);
    } finally {
        isFetching = false;
    }
}

function loadSavedProxies() {
    try {
        if (fs.existsSync(PROXY_FILE)) {
            const data = JSON.parse(fs.readFileSync(PROXY_FILE, 'utf8'));
            if (data.proxies && data.proxies.length > 0) {
                workingProxies = data.proxies.map(p => ({ proxy: p, latency: 0, working: true }));
                if (data.updatedAt) {
                    const parsed = Date.parse(data.updatedAt);
                    if (!Number.isNaN(parsed)) {
                        lastFetchTime = parsed;
                    }
                }
                console.log(`[ProxyManager] Loaded ${workingProxies.length} saved proxies`);
                return true;
            }
        }
    } catch (e) {
        console.error('[ProxyManager] Failed to load saved proxies:', e.message);
    }
    return false;
}

function getRandomProxy(options = {}) {
    if (workingProxies.length === 0) return null;
    const exclude = options.exclude instanceof Set ? options.exclude : new Set();
    const candidates = workingProxies.filter(item => !exclude.has(item.proxy));
    if (candidates.length === 0) return null;
    const index = Math.floor(Math.random() * candidates.length);
    return candidates[index].proxy;
}

function getProxyArg() {
    const proxy = getRandomProxy();
    return proxy ? `--proxy "${proxy}"` : '';
}

async function initProxyManager() {
    const loaded = loadSavedProxies();
    
    const oneDay = 24 * 60 * 60 * 1000;
    const shouldRefresh = !loaded || (Date.now() - lastFetchTime) > oneDay;
    
    if (shouldRefresh) {
        await fetchAndValidateProxies();
    }
    
    setInterval(async () => {
        if (workingProxies.length < MIN_WORKING_PROXIES) {
            await fetchAndValidateProxies();
        }
    }, 6 * 60 * 60 * 1000);
}

function getProxyStatus() {
    return {
        workingCount: workingProxies.length,
        lastUpdate: lastFetchTime ? new Date(lastFetchTime).toISOString() : null,
        proxies: workingProxies.slice(0, 10).map(p => p.proxy)
    };
}

module.exports = {
    initProxyManager,
    getRandomProxy,
    getProxyArg,
    getProxyStatus,
    fetchAndValidateProxies
};
