import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import HomeScreen from "./src/screens/HomeScreen";
import EditorScreen from "./src/screens/EditorScreen";
import LibraryScreen from "./src/screens/LibraryScreen";
import DemoScreen from "./src/screens/DemoScreen";
import VideoCartoonScreen from "./src/screens/VideoCartoonScreen";
import StoryMakerScreen from "./src/screens/StoryMakerScreen";
import HandDrawScreen from "./src/screens/HandDrawScreen";
import JarvisScreen from "./src/screens/JarvisScreen";
import YouTubeScreen from "./src/screens/YouTubeScreen";
import { loadMovie } from "./src/lib/storage";
import { newMovie } from "./src/lib/scene";
import * as FileSystem from "expo-file-system";
import { setVideoBgDir } from "./src/art/videoBg";
import { loadUserChars } from "./src/lib/userChars";

setVideoBgDir((FileSystem.documentDirectory ?? "") + "videobg/"); // ভিডিও-পটভূমির ফাইল রাখার ফোল্ডার
import type { Movie } from "./src/lib/scene";

export default function App() {
  const [movie, setMovie] = useState<Movie | null>(null);
  const [lib, setLib] = useState(false);
  const [demo, setDemo] = useState(false);
  const [vid, setVid] = useState(false);
  const [story, setStory] = useState(false);
  const [hand, setHand] = useState(false);
  const [jv, setJv] = useState(false);
  const [yt, setYt] = useState(false);
  const [storyText, setStoryText] = useState<string | undefined>(undefined);
  const [ready, setReady] = useState(false);
  useEffect(() => { loadUserChars().finally(() => setReady(true)); }, []);   // নিজের ছবির চরিত্রগুলো আগে নিবন্ধন, তারপর পর্দা
  return (
    <>
      <StatusBar style="light" />
      {!ready ? null : movie ? <EditorScreen key={movie.id} initial={movie} onBack={() => setMovie(null)} />
        : yt ? <YouTubeScreen onBack={() => setYt(false)} />
        : jv ? <JarvisScreen onBack={() => setJv(false)}
            onNav={(to) => { setJv(false); if (to === "story") setStory(true); else if (to === "hand") setHand(true); else if (to === "video") setVid(true); else if (to === "library") setLib(true); else if (to === "demo") setDemo(true); else if (to === "youtube") setYt(true); }}
            onStory={(tx) => { setStoryText(tx); setJv(false); setStory(true); }}
            onNewProject={(name) => { setJv(false); setMovie(newMovie(name)); }}
            onOpenProject={(id) => { loadMovie(id).then((m) => { setJv(false); setMovie(m); }).catch(() => setJv(false)); }} />
        : hand ? <HandDrawScreen onBack={() => setHand(false)} />
        : story ? <StoryMakerScreen initialText={storyText} onBack={() => { setStory(false); setStoryText(undefined); }} onOpen={(m) => { setStory(false); setMovie(m); }} />
        : vid ? <VideoCartoonScreen onBack={() => setVid(false)} onOpen={(m) => { setVid(false); setMovie(m); }} />
        : demo ? <DemoScreen onBack={() => setDemo(false)} />
        : lib ? <LibraryScreen onBack={() => setLib(false)} />
        : <HomeScreen onOpen={setMovie} onLibrary={() => setLib(true)} onDemo={() => setDemo(true)} onVideo={() => setVid(true)} onStory={() => setStory(true)} onHandDraw={() => setHand(true)} onJarvis={() => setJv(true)} onYouTube={() => setYt(true)} />}
    </>
  );
}
