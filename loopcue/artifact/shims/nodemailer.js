// Email goes to the sandbox outbox in the artifact; real SMTP needs the Node server.
export default {
  createTransport() {
    throw new Error('SMTP is not available in the browser build');
  },
};
