const readline = require('readline');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const git = require('./git');
const github = require('./github');

const VERSION = '1.0.0';

const RED = '\x1b[0;31m';
const GREEN = '\x1b[0;32m';
const YELLOW = '\x1b[1;33m';
const BLUE = '\x1b[0;34m';
const NC = '\x1b[0m';

function info(msg) { console.log(`${BLUE}[INFO]${NC}  ${msg}`); }
function ok(msg) { console.log(`${GREEN}[OK]${NC}    ${msg}`); }
function warn(msg) { console.log(`${YELLOW}[WARN]${NC}  ${msg}`); }
function error(msg) { console.error(`${RED}[ERROR]${NC} ${msg}`); process.exit(1); }

function createRL() {
  return readline.createInterface({ input: process.stdin, output: process.stdout });
}

function ask(rl, prompt, hidden = false) {
  return new Promise((resolve) => {
    if (hidden) {
      process.stdout.write(prompt);
      const stdin = process.stdin;
      const wasRaw = stdin.isRaw;
      if (stdin.isTTY) stdin.setRawMode(true);
      let buf = '';
      const onData = (ch) => {
        const c = ch.toString();
        if (c === '\n' || c === '\r') {
          if (stdin.isTTY) stdin.setRawMode(wasRaw ?? false);
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(buf);
        } else if (c === '\u0003') {
          process.exit();
        } else if (c === '\u007f' || c === '\b') {
          if (buf.length > 0) {
            buf = buf.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else {
          buf += c;
          process.stdout.write('*');
        }
      };
      stdin.on('data', onData);
    } else {
      rl.question(prompt, resolve);
    }
  });
}

async function run() {
  console.log('');
  console.log('========================================');
  console.log(`  gitpush v${VERSION} - 一键推送到 GitHub`);
  console.log('========================================');
  console.log('');

  const rl = createRL();

  try {
    // ========== 第 0 步：选择项目目录 ==========
    console.log('【第 0 步】选择项目目录');
    const inputDir = await ask(rl, '  请输入项目目录路径（直接回车使用当前目录）: ');

    let projectDir;
    if (!inputDir) {
      projectDir = process.cwd();
    } else {
      projectDir = config.expandHome(inputDir);
      if (!fs.existsSync(projectDir) || !fs.statSync(projectDir).isDirectory()) {
        error(`目录不存在: ${inputDir}`);
      }
      projectDir = fs.realpathSync(projectDir);
    }
    console.log(`  项目目录: ${projectDir}`);
    console.log('');

    // ========== 加载/创建配置 ==========
    let cfg = config.load();
    if (!cfg.GITHUB_USER || !cfg.GITHUB_TOKEN || !cfg.GIT_SSH_KEY) {
      console.log(`【首次使用】请输入你的 GitHub 信息，将保存到 ${config.CONFIG_FILE}`);
      console.log('');

      while (!cfg.GITHUB_USER) {
        cfg.GITHUB_USER = (await ask(rl, '  GitHub 用户名: ')).trim();
      }

      while (!cfg.GITHUB_TOKEN) {
        cfg.GITHUB_TOKEN = (await ask(rl, '  Personal Access Token（用于 API 创建仓库）: ', true)).trim();
        if (!cfg.GITHUB_TOKEN) console.log(`  ${RED}Token 不能为空${NC}`);
      }
      console.log('');

      while (!cfg.GIT_SSH_KEY) {
        const keyPath = (await ask(rl, '  SSH 私钥路径（用于 git 推送，如 ~/.ssh/id_ed25519）: ')).trim();
        cfg.GIT_SSH_KEY = config.expandHome(keyPath);
        if (!fs.existsSync(cfg.GIT_SSH_KEY)) {
          console.log(`  ${RED}文件不存在: ${cfg.GIT_SSH_KEY}${NC}`);
          cfg.GIT_SSH_KEY = '';
        }
      }

      config.save(cfg);
      ok(`配置已保存到 ${config.CONFIG_FILE}`);
      console.log('');
    } else {
      info(`已加载配置: ${config.CONFIG_FILE}`);
    }

    const sshCmd = `ssh -i ${config.expandHome(cfg.GIT_SSH_KEY)} -o StrictHostKeyChecking=no`;

    // ========== 第 1 步：Git 仓库检查 ==========
    console.log('【第 1 步】检查 Git 仓库');

    if (!git.isGitRepo(projectDir)) {
      git.addSafeDirectory(projectDir);
    }

    if (!git.isGitRepo(projectDir)) {
      warn('该项目不是 Git 仓库');
      const initConfirm = (await ask(rl, '  是否初始化？(Y/n): ')).trim();
      if (initConfirm !== 'n' && initConfirm !== 'N') {
        git.init(projectDir);
        ok('Git 仓库已初始化');
      } else {
        error('已取消');
      }
    }
    console.log('');

    // ========== 第 2 步：GitHub 仓库 ==========
    console.log('【第 2 步】配置 GitHub 仓库');

    let repoPath = '';
    let replaceRemote = false;
    const existingRemote = git.getRemoteUrl(projectDir);

    if (existingRemote) {
      repoPath = github.extractRepoFromUrl(existingRemote) || '';
      console.log(`  当前远程: ${existingRemote}`);
      if (repoPath) console.log(`  仓库: ${repoPath}`);
      const answer = (await ask(rl, '  是否替换为新的仓库地址？(y/N): ')).trim();
      replaceRemote = answer === 'y' || answer === 'Y';
      if (!replaceRemote) {
        console.log('');
        info('使用现有远程仓库');
      }
    }

    if (!existingRemote || replaceRemote) {
      const defaultRepo = path.basename(projectDir);
      repoPath = (await ask(rl, `  请输入 GitHub 仓库名称 (如: owner/repo) [默认: ${defaultRepo}]: `)).trim();
      if (!repoPath) repoPath = defaultRepo;

      if (!repoPath.includes('/')) {
        repoPath = `${cfg.GITHUB_USER}/${repoPath}`;
        console.log(`  自动补全为: ${repoPath}`);
      }

      console.log('  检查仓库是否存在...');
      const exists = await github.repoExists(repoPath, cfg.GITHUB_TOKEN);

      if (exists === true) {
        ok(`仓库已存在: https://github.com/${repoPath}`);
      } else if (exists === false) {
        console.log('  仓库不存在，正在创建...');
        const repoName = repoPath.split('/')[1];
        const created = await github.createRepo(repoName, cfg.GITHUB_TOKEN);
        if (created) {
          ok(`仓库已创建: https://github.com/${repoPath}`);
        } else {
          warn('创建失败，请手动创建或检查 Token');
          const answer = (await ask(rl, '  是否继续推送？(y/N): ')).trim();
          if (answer !== 'y' && answer !== 'Y') error('已取消');
        }
      } else {
        warn('无法连接 GitHub API，跳过仓库检查');
      }

      const remoteUrl = `git@github.com:${repoPath}.git`;
      if (existingRemote) {
        git.setRemoteUrl(remoteUrl, projectDir);
      } else {
        git.addRemote(remoteUrl, projectDir);
      }
      ok('远程仓库已配置（SSH）');
    }
    console.log('');

    // ========== 第 3 步：提交代码 ==========
    console.log('【第 3 步】提交代码');

    const currentBranch = git.getCurrentBranch(projectDir);
    const hasChangesDetected = git.hasChanges(projectDir);

    if (hasChangesDetected) {
      console.log('  检测到未提交的变更');
      let commitMsg = '';
      while (!commitMsg) {
        commitMsg = (await ask(rl, '  请输入提交说明: ')).trim();
        if (!commitMsg) console.log(`  ${RED}提交说明不能为空${NC}`);
      }
      const committed = git.commit(commitMsg, projectDir);
      if (!committed) error('提交失败，请检查 git 配置');
      ok(`已提交: ${commitMsg}`);
    } else {
      warn('没有新的变更需要提交');
      const answer = (await ask(rl, '  是否仍然强制推送？(y/N): ')).trim();
      if (answer !== 'y' && answer !== 'Y') {
        console.log('  已取消');
        return;
      }
    }
    console.log('');

    // ========== 第 4 步：推送到 GitHub ==========
    console.log('【第 4 步】推送到 GitHub（SSH）');
    console.log(`  分支: ${currentBranch}`);
    console.log(`  SSH 密钥: ${config.expandHome(cfg.GIT_SSH_KEY)}`);

    const hasTracking = git.hasTrackingBranch(projectDir);

    if (!hasTracking) {
      console.log('  首次推送，建立跟踪...');
      let success = git.push(currentBranch, sshCmd, projectDir);
      if (!success) {
        warn('首次推送失败，尝试强制推送...');
        git.push(currentBranch, sshCmd, projectDir, true);
      }
    } else {
      let success = git.pushWithTracking(sshCmd, projectDir);
      if (!success) {
        warn('推送失败，尝试强制推送...');
        git.pushWithTracking(sshCmd, projectDir, true);
      }
    }

    console.log('');
    console.log('========================================');
    ok('全部完成！');
    console.log(`  项目: ${projectDir}`);
    console.log(`  仓库: https://github.com/${repoPath}`);
    console.log('========================================');
  } finally {
    rl.close();
  }
}

module.exports = { run };
