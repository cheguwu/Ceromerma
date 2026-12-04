import {spawn} from 'node:child_process';
const c=spawn(process.execPath,['--test','--test-name-pattern=rendimiento','tests/integration.test.js'],{stdio:'inherit'});c.on('exit',code=>process.exit(code||0));
