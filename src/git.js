const { execSync, exec } = require('child_process');

function run(cmd, opts = {}) {
  try {
    return execSync(cmd, { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], ...opts }).trim();
  } catch {
    return null;
  }
}

function isGitRepo(dir) {
  try {
    execSync('git rev-parse --git-dir', { cwd: dir, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function init(dir) {
  execSync('git init', { cwd: dir, stdio: 'pipe' });
}

function addSafeDirectory(dir) {
  run(`git config --global --add safe.directory "${dir}"`);
}

function getCurrentBranch(dir) {
  return run('git rev-parse --abbrev-ref HEAD', { cwd: dir });
}

function hasChanges(dir) {
  const staged = run('git diff --quiet --cached', { cwd: dir });
  const unstaged = run('git diff --quiet', { cwd: dir });
  const untracked = run('git ls-files --others --exclude-standard', { cwd: dir });
  return staged === null || unstaged === null || (untracked && untracked.length > 0);
}

function hasTrackingBranch(dir) {
  try {
    execSync('git rev-parse --abbrev-ref --symbolic-full-name @{upstream}', { cwd: dir, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function commit(message, dir) {
  try {
    execSync('git add .', { cwd: dir, stdio: 'pipe' });
    execSync(`git commit -m "${message}"`, { cwd: dir, stdio: 'pipe' });
    return true;
  } catch (err) {
    console.error(err.stderr?.toString() || err.message);
    return false;
  }
}

function getRemoteUrl(dir) {
  return run('git remote get-url origin', { cwd: dir });
}

function addRemote(url, dir) {
  execSync(`git remote add origin "${url}"`, { cwd: dir, stdio: 'pipe' });
}

function setRemoteUrl(url, dir) {
  execSync(`git remote set-url origin "${url}"`, { cwd: dir, stdio: 'pipe' });
}

function push(branch, sshCmd, dir, force = false) {
  const env = { ...process.env, GIT_SSH_COMMAND: sshCmd };
  const forceFlag = force ? ' --force' : '';
  try {
    execSync(`git push -u origin "${branch}"${forceFlag}`, { cwd: dir, stdio: 'inherit', env });
    return true;
  } catch (err) {
    console.error(err.stderr?.toString() || err.message);
    return false;
  }
}

function pushWithTracking(sshCmd, dir, force = false) {
  const env = { ...process.env, GIT_SSH_COMMAND: sshCmd };
  const forceFlag = force ? ' --force' : '';
  try {
    execSync(`git push${forceFlag}`, { cwd: dir, stdio: 'inherit', env });
    return true;
  } catch (err) {
    console.error(err.stderr?.toString() || err.message);
    return false;
  }
}

module.exports = {
  isGitRepo,
  init,
  addSafeDirectory,
  getCurrentBranch,
  hasChanges,
  hasTrackingBranch,
  commit,
  getRemoteUrl,
  addRemote,
  setRemoteUrl,
  push,
  pushWithTracking,
};
