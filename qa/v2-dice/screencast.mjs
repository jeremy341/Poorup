// Records real rendered frames from the live local board; never samples a synthesized replay.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

export async function beginScreencast(page, directory, label) {
  const client = await page.context().newCDPSession(page);
  const frames = [];
  client.on('Page.screencastFrame', frame => recordFrame(client, frames, frame));
  await startFramePump(page);
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
  // Give the viewer a beat to establish the board before the real action.
  await sleep(220);
  return () => finishScreencast(client, page, frames, directory, label);
}

function recordFrame(client, frames, frame) {
  void client.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
  const time = frame.metadata?.timestamp;
  if (Number.isFinite(time) && isNewFrame(frames, time)) frames.push({ time, data: frame.data });
}

function isNewFrame(frames, time) {
  return !frames.length || time > frames.at(-1).time;
}

async function startFramePump(page) {
  await page.evaluate(() => {
    const pixel = document.createElement('i');
    pixel.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;z-index:9999;pointer-events:none';
    pixel.setAttribute('aria-hidden', 'true');
    document.body.append(pixel);
    let phase = false;
    const interval = setInterval(() => { phase = !phase; pixel.style.background = phase ? '#101514' : '#202c24'; }, 32);
    window.__stopDiceFramePump = () => { clearInterval(interval); pixel.remove(); delete window.__stopDiceFramePump; };
  });
}

async function finishScreencast(client, page, frames, directory, label) {
  await client.send('Page.stopScreencast');
  await client.detach();
  await page.evaluate(() => window.__stopDiceFramePump?.());
  const observedSeconds = (frames.at(-1)?.time || 0) - (frames[0]?.time || 0);
  assertCompleteCapture(frames, observedSeconds);
  return { encode: () => encodeFrames(frames, observedSeconds, directory, label) };
}

function assertCompleteCapture(frames, observedSeconds) {
  assert.ok(frames.length >= 12 && observedSeconds >= 1.25,
    `Incomplete recorded toss (${frames.length} raw frames, ${observedSeconds.toFixed(2)} seconds).`);
}

async function encodeFrames(frames, observedSeconds, directory, label) {
  const imageDir = path.resolve(directory, `${label}-frames`);
  await mkdir(imageDir, { recursive: true });
  const entries = [];
  for (const [index, frame] of frames.entries()) await appendFrameEntries(imageDir, entries, index, frame, frames);
  const manifest = path.join(imageDir, 'observed.ffconcat');
  await writeFile(manifest, `ffconcat version 1.0\n${entries.join('\n')}\n`);
  const target = path.resolve(directory, `${label}.mp4`);
  encodeVideo(manifest, target);
  return { file: target, observedFrames: frames.length, observedSeconds };
}

async function appendFrameEntries(imageDir, entries, index, frame, frames) {
  const name = `${String(index).padStart(4, '0')}.jpg`;
  await writeFile(path.join(imageDir, name), Buffer.from(frame.data, 'base64'));
  entries.push(`file '${name}'`);
  if (index + 1 < frames.length) entries.push(`duration ${Math.max(1 / 120, frames[index + 1].time - frame.time).toFixed(6)}`);
}

function encodeVideo(manifest, target) {
  const output = spawnSync(process.env.FFMPEG_BIN || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', manifest,
    '-vf', 'fps=30,scale=1280:-2,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-threads', '2', '-movflags', '+faststart', target], { encoding: 'utf8' });
  if (output.status !== 0) throw new Error(output.stderr || output.error?.message || 'FFmpeg encoding failed.');
}
