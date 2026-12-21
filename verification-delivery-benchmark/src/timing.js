// The trigger is the API call (or form submit) that asks the provider to send the message.
// We keep the time the call started and the time it returned; latency is measured from the return.
export async function timed(call) {
  const triggerStartedAt = new Date();
  const result = await call();
  const triggerReturnedAt = new Date();
  return { triggerStartedAt, triggerReturnedAt, result };
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
