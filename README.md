# Pulse Monitor

[Open Pulse](https://xosh.org/heart-rate/) · A fingertip heart rate recorder for phones. Runs in the browser and works offline after the first load.

Tap **Start measuring**, allow camera access and rest a fingertip lightly across the rear camera and flash. Keep still while Pulse looks for a repeating signal. Tap **Stop measuring** to see the session average, minimum and maximum. **Try demo** runs a synthetic signal without the camera and never saves to history.

## Reading the graph

The line shows the optical signal. White dots mark candidate peaks and the dashed line shows the detector threshold. Choose a 10, 20 or 30 second window or expand the graph for a closer look.

- A dash in the BPM display means the app has no reliable estimate at that point. The waveform can still be useful. A break in the line marks missing or rejected camera data.
- Motion, pressure changes, uneven light and irregular pulses can cause missed or incorrect readings. Periodic movement can look like a pulse. The checks below use generated signals. Pulse has no clinical validation and should not be used for medical decisions.
- Select a recording in **History** and drag the timeline to inspect a moment. **Save graph** downloads the visible window as a PNG. **Export all** downloads a JSON copy of the full recordings.
- Tap **Reanalyse** to check a saved waveform with the current detector. **Show saved** brings back the original readings at the same timeline position. Both views leave the recording unchanged.

## Storage

Camera images stay in memory. Pulse saves time-stamped waveform samples and estimates in this browser on this device. Clearing site data removes recordings. The oldest recordings can be removed when the recording limit or local storage capacity is reached. Export anything you want to keep.

New recordings use version 5 and include the original displayed BPM and peak markers. Older version 4 recordings remain readable. Their waveform is reanalysed during review, so the result can differ from the original saved average.

## Run locally

No dependencies or build step. Run `python3 -m http.server 8080` from the repository and open [localhost](http://localhost:8080/). Camera access on a phone requires a secure context such as HTTPS.

Run `node test/run-tests.js` to exercise the detector, synthetic camera frames, display and recording logic, and service worker cache. A physical device is still needed to check actual camera and flash behaviour.

## Background

I needed this because yesterday my heart rate shot to 200 (jolted off a nap in a train) and most apps failed to read it, including Google Fit. I could feel my heart pounding crazily but I couldn't actually check it.

(Vibe coded with Gemini 3 Pro, 2nd or 3rd attempt, many prompts)

<details>
<summary>Original interface screenshots</summary>

![Original monitoring screen](Screenshot1.png)
![Original recording review](Screenshot2.png)

</details>
