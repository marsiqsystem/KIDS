import { API_URL } from "@/lib/api";
import type { Lang } from "./words";
import { VOICE_CLIPS } from "./voice-clips";

/**
 * The guided entry's pictures and sounds.
 *
 * FILMS are not shipped inside the app. Twelve megabytes of video in an
 * over-the-air update would land on every phone, signed in or not, and on
 * builds 14–15 that cannot play video at all. They live on the website
 * (public/udaan/films, ~0.5 MB each, 720x1280, no sound) and stream when a
 * scene opens.
 *
 * POSTERS (one still per film, ~17 kB) ARE shipped, so every scene shows its
 * picture at once, even offline, and builds without a video player still get
 * a living picture (Film.tsx moves it slowly).
 *
 * VOICE clips are shipped when they exist: voice-<lang>-<scene>.mp3, cut from
 * the one-take recording per language. Until then VOICE is empty and scenes
 * are silent.
 */
export const FILM: Record<string, { file: string; loop: boolean }> = {
  open: { file: "01-open", loop: true },
  lang: { file: "02-lang", loop: true },
  who: { file: "03-who", loop: true },
  card: { file: "04-card", loop: true },
  scan: { file: "04-card", loop: true },
  typeid: { file: "05b-typeid", loop: true },
  findname: { file: "06a-findname", loop: true },
  finddob: { file: "06b-finddob", loop: true },
  cardbirthday: { file: "06b-finddob", loop: true },
  deciding: { file: "07-deciding", loop: true },
  isyou: { file: "08-isyou", loop: true },
  whichone: { file: "08-isyou", loop: true },
  mobile: { file: "09-mobile", loop: true },
  password: { file: "10-password", loop: true },
  celebrate: { file: "11-celebrate", loop: false },
  welcomeback: { file: "12-welcomeback", loop: true },
  pending: { file: "13-pending", loop: true },
  approved: { file: "13b-approved", loop: false },
  class: { file: "14-class", loop: true },
  school: { file: "15-school", loop: true },
  sent: { file: "16-sent", loop: false },
  staffname: { file: "17a-staffname", loop: true },
  staffclass: { file: "17a-staffname", loop: true },
  staffmobile: { file: "17a-staffname", loop: true },
  staffsent: { file: "16-sent", loop: false },
  help: { file: "18-help", loop: true },
  "err-net": { file: "E1-err-net", loop: true },
  "err-camera": { file: "E2-err-camera", loop: true },
  "err-card": { file: "E3-err-card", loop: true },
  "err-pass": { file: "E4-err-pass", loop: true },
  "err-notfound": { file: "E5-err-notfound", loop: true },
};

export const filmUrl = (file: string) => `${API_URL}/udaan/films/film-${file}.mp4`;

export const POSTER: Record<string, number> = {
  "01-open": require("../../assets/udaan/posters/film-01-open.jpg"),
  "02-lang": require("../../assets/udaan/posters/film-02-lang.jpg"),
  "03-who": require("../../assets/udaan/posters/film-03-who.jpg"),
  "04-card": require("../../assets/udaan/posters/film-04-card.jpg"),
  "05b-typeid": require("../../assets/udaan/posters/film-05b-typeid.jpg"),
  "06a-findname": require("../../assets/udaan/posters/film-06a-findname.jpg"),
  "06b-finddob": require("../../assets/udaan/posters/film-06b-finddob.jpg"),
  "07-deciding": require("../../assets/udaan/posters/film-07-deciding.jpg"),
  "08-isyou": require("../../assets/udaan/posters/film-08-isyou.jpg"),
  "09-mobile": require("../../assets/udaan/posters/film-09-mobile.jpg"),
  "10-password": require("../../assets/udaan/posters/film-10-password.jpg"),
  "11-celebrate": require("../../assets/udaan/posters/film-11-celebrate.jpg"),
  "12-welcomeback": require("../../assets/udaan/posters/film-12-welcomeback.jpg"),
  "13-pending": require("../../assets/udaan/posters/film-13-pending.jpg"),
  "13b-approved": require("../../assets/udaan/posters/film-13b-approved.jpg"),
  "14-class": require("../../assets/udaan/posters/film-14-class.jpg"),
  "15-school": require("../../assets/udaan/posters/film-15-school.jpg"),
  "16-sent": require("../../assets/udaan/posters/film-16-sent.jpg"),
  "17a-staffname": require("../../assets/udaan/posters/film-17a-staffname.jpg"),
  "18-help": require("../../assets/udaan/posters/film-18-help.jpg"),
  "E1-err-net": require("../../assets/udaan/posters/film-E1-err-net.jpg"),
  "E2-err-camera": require("../../assets/udaan/posters/film-E2-err-camera.jpg"),
  "E3-err-card": require("../../assets/udaan/posters/film-E3-err-card.jpg"),
  "E4-err-pass": require("../../assets/udaan/posters/film-E4-err-pass.jpg"),
  "E5-err-notfound": require("../../assets/udaan/posters/film-E5-err-notfound.jpg"),
};

export type Pose = "perched" | "flyUp" | "flyDown" | "wait" | "happy";
export const BIRD: Record<Pose, number> = {
  perched: require("../../assets/udaan/bird/perched.webp"),
  flyUp: require("../../assets/udaan/bird/fly-up.webp"),
  flyDown: require("../../assets/udaan/bird/fly-down.webp"),
  wait: require("../../assets/udaan/bird/wait.webp"),
  happy: require("../../assets/udaan/bird/happy.webp"),
};

/** `${lang}-${scene}` → clip. Filled in by voice-clips.ts once the recordings are cut. */
export function voiceClip(lang: Lang, scene: string): number | null {
  return VOICE_CLIPS[`${lang}-${scene}`] ?? null;
}
