const config = require('./config');
const git = require('./git');
const github = require('./github');
const cli = require('./cli');

module.exports = { config, git, github, run: cli.run };
