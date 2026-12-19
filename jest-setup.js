// Jest setup provided by Grafana scaffolding
import './.config/jest-setup';

// React's scheduler keeps a MessageChannel open in Node, so Jest never exits after a test that
// loads React's renderer. Without MessageChannel, React uses timers instead, which end normally.
delete global.MessageChannel;
