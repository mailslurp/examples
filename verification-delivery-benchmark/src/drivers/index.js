import supabase from './supabase.js';
import clerk from './clerk.js';
import appwrite from './appwrite.js';
import firebase from './firebase.js';
import { cognito, sns } from './playgrounds.js';

export const DRIVERS = [supabase, clerk, appwrite, firebase, cognito, sns];

// The current label of a flow, so results from older runs are summarised under today's names.
export function flowLabel(provider, flowName) {
  return DRIVERS.find(driver => driver.provider === provider || driver.key === provider)?.flows[flowName]?.label;
}
