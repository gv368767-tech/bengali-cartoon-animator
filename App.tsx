import React, { useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import HomeScreen from "./src/screens/HomeScreen";
import EditorScreen from "./src/screens/EditorScreen";
import LibraryScreen from "./src/screens/LibraryScreen";
import DemoScreen from "./src/screens/DemoScreen";
import VideoCartoonScreen from "./src/screens/VideoCartoonScreen";
import StoryMakerScreen from "./src/screens/StoryMakerScreen";
import HandDrawScreen from "./src/screens/HandDrawScreen";
import RigLabScreen from "./src/screens/RigLabScreen";
import SongScreen from "./src/screens/SongScreen";
import AbcSongScreen from "./src/screens/AbcSongScreen";
import Char3DScreen from "./src/screens/Char3DScreen";
import { loadMovie } from "./src/lib/storage";
import { newMovie } from "./src/lib/scene";
import * as FileSystem from "expo-file-system";
import { setVideoBgDir } from "./src/art/videoBg";
import { loadUserChars } from "./src/lib/userChars";

setVideoBgDir((FileSystem.documentDirectory ?? "") + "videobg/"); // ভিডিও-পটভূমির ফাইল রাখার ফোল্ডার
import type { Movie } from "./src/lib/scene";
import { logCrash } from "./src/selfdev/runtime";
import SelfDevScreen from "./src/screens/SelfDevScreen";

// ত্রুটি ধরা: অ্যাপ হঠাৎ বন্ধ না হয়ে ত্রুটির লেখা দেখায় (ছবি তুলে পাঠালে ঠিক করা যায়)
let showCrash: ((m: string) => void) | null = null, lastCrash = "";
try { const EU = (global as any).ErrorUtils, old = EU?.getGlobalHandler?.(); EU?.setGlobalHandler?.((e: any, fatal?: boolean) => { logCrash(e); lastCrash = String(e?.message ?? e) + "\n" + String(e?.stack ?? "").split("\n").slice(0, 6).join("\n"); showCrash?.(lastCrash); if (!showCrash) old?.(e, fatal); }); } catch { /* */ }
class Boundary extends React.Component<{ children: any }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: any) { return { err: String(e?.message ?? e) + "\n" + String(e?.stack ?? "").split("\n").slice(0, 6).join("\n") }; }
  componentDidCatch(e: any) { logCrash(e); }
  componentDidMount() { showCrash = (m) => this.setState({ err: m }); if (lastCrash) this.setState({ err: lastCrash }); }
  componentWillUnmount() { showCrash = null; }
  render() {
    if (!this.state.err) return this.props.children;
    return (<View style={{ flex: 1, backgroundColor: "#200a0a", padding: 20, paddingTop: 60 }}><Text style={{ color: "#ffb4ae", fontSize: 18, fontWeight: "800" }}>⚠ অ্যাপে একটি সমস্যা হয়েছে</Text><Text style={{ color: "#ffd9d6", marginVertical: 12 }}>এই পর্দার ছবি তুলে পাঠান, তাহলে ঠিক করতে পারব।</Text><Text selectable style={{ color: "#fff", fontSize: 12 }}>{this.state.err}</Text><TouchableOpacity onPress={() => { lastCrash = ""; this.setState({ err: "" }); }} style={{ backgroundColor: "#19d3ff", padding: 14, borderRadius: 10, marginTop: 20, alignItems: "center" }}><Text style={{ fontWeight: "800" }}>আবার চেষ্টা করুন</Text></TouchableOpacity></View>);
  }
}

export default function App() {
  const [movie, setMovie] = useState<Movie | null>(null);
  const [lib, setLib] = useState(false);
  const [demo, setDemo] = useState(false);
  const [vid, setVid] = useState(false);
  const [story, setStory] = useState(false);
  const [hand, setHand] = useState(false);
  const [rigLab, setRigLab] = useState(false);
  const [song, setSong] = useState(false);
  const [abc, setAbc] = useState(false);
  const [c3d, setC3d] = useState(false);
  const [sd, setSd] = useState(false);
  const [storyText, setStoryText] = useState<string | undefined>(undefined);
  const [ready, setReady] = useState(false);
  useEffect(() => { FileSystem.deleteAsync((FileSystem.documentDirectory ?? "") + "yt_state.json", { idempotent: true }).catch(() => {}); /* পুরোনো YouTube লগইন-তথ্য মুছে ফেলা */ loadUserChars().finally(() => setReady(true)); }, []);   // নিজের ছবির চরিত্রগুলো আগে নিবন্ধন, তারপর পর্দা
  return (
    <Boundary><>
      <StatusBar style="light" />
      {!ready ? null : movie ? <EditorScreen key={movie.id} initial={movie} onBack={() => setMovie(null)} />
        : rigLab ? <RigLabScreen onBack={() => setRigLab(false)} />
        : song ? <SongScreen onBack={() => setSong(false)} />
        : abc ? <AbcSongScreen onBack={() => setAbc(false)} />
        : c3d ? <Char3DScreen onBack={() => setC3d(false)} />
        : sd ? <SelfDevScreen onBack={() => setSd(false)} />
        : hand ? <HandDrawScreen onBack={() => setHand(false)} />
        : story ? <StoryMakerScreen initialText={storyText} onBack={() => { setStory(false); setStoryText(undefined); }} onOpen={(m) => { setStory(false); setMovie(m); }} />
        : vid ? <VideoCartoonScreen onBack={() => setVid(false)} onOpen={(m) => { setVid(false); setMovie(m); }} />
        : demo ? <DemoScreen onBack={() => setDemo(false)} />
        : lib ? <LibraryScreen onBack={() => setLib(false)} />
        : <HomeScreen onOpen={setMovie} onLibrary={() => setLib(true)} onDemo={() => setDemo(true)} onVideo={() => setVid(true)} onStory={() => setStory(true)} onHandDraw={() => setHand(true)} onRigLab={() => setRigLab(true)} onSong={() => setSong(true)} onAbc={() => setAbc(true)} on3D={() => setC3d(true)} />}
    </></Boundary>
  );
}
