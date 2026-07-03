const https = require('https');

function apiRequest(method, apiPath, token, body = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.github.com',
      path: apiPath,
      method,
      headers: {
        'User-Agent': 'gitpush-cli',
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github.v3+json',
      },
    };
    if (body) {
      options.headers['Content-Type'] = 'application/json';
    }

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({ statusCode: res.statusCode, data });
      });
    });

    req.on('error', (err) => reject(err));
    req.setTimeout(10000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function repoExists(repoPath, token) {
  try {
    const res = await apiRequest('GET', `/repos/${repoPath}`, token);
    return res.statusCode === 200;
  } catch {
    return null;
  }
}

async function createRepo(repoName, token) {
  try {
    const res = await apiRequest('POST', '/user/repos', token, {
      name: repoName,
      private: false,
      auto_init: false,
    });
    return res.statusCode === 201;
  } catch {
    return false;
  }
}

function extractRepoFromUrl(url) {
  const match = url.match(/github\.com[/:](.+?)(?:\.git)?$/);
  return match ? match[1] : null;
}

module.exports = { repoExists, createRepo, extractRepoFromUrl };
