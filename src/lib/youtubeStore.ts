// শুধু "সংযুক্ত আছে কি না" মনে রাখে। কোনো টোকেন/secret ডিস্কে রাখা হয় না (টোকেন Google Play Services দেয়)।
import * as FileSystem from "expo-file-system";
const P = () => (FileSystem.documentDirectory ?? "") + "yt_state.json";
export async function loadConnected(): Promise<boolean> { try { return JSON.parse(await FileSystem.readAsStringAsync(P())).connected === true; } catch { return false; } }
export async function saveConnected(v: boolean) { await FileSystem.writeAsStringAsync(P(), JSON.stringify({ connected: v })); }
