import assert from "node:assert/strict";
import { test } from "node:test";
import { audioScatterX, averagePccMetric, compareAudioProjects, EARBUDS_PCC_AXES, parseAudioChartNumber, parseAudioChartPercent, pccProjectSeries } from "../src/lib/audio-chart-data.ts";

test("Audio charts use only numeric metric cells", () => {
  assert.equal(parseAudioChartNumber(" 1,234.5 "), 1234.5);
  assert.equal(parseAudioChartNumber("-0.25"), -0.25);
  assert.equal(parseAudioChartNumber(""), null);
  assert.equal(parseAudioChartNumber("N/A"), null);
  assert.equal(parseAudioChartPercent("32.17%"), 32.17);
  assert.equal(parseAudioChartPercent("0.5"), 0.5);
  assert.equal(parseAudioChartPercent("N/A"), null);
});

test("Audio project charts sort by Roadmap date, then name, with undated projects last", () => {
  const projects = [
    { project: "NoDate", launchDate: "" },
    { project: "Zeus", launchDate: "2026-08" },
    { project: "Alpha", launchDate: "2026-08" },
    { project: "Before", launchDate: "2026-07" },
  ];
  assert.deepEqual(projects.sort(compareAudioProjects).map(({ project }) => project), ["Before", "Alpha", "Zeus", "NoDate"]);
});

test("Rx Loudness scatter reverses only the horizontal scale", () => {
  assert.equal(audioScatterX(20, 20, 80, true), 1);
  assert.equal(audioScatterX(80, 20, 80, true), 0);
  assert.equal(audioScatterX(20, 20, 80), 0);
});

test("Earbuds radar uses the five requested PCC fields and averages valid correlations", () => {
  assert.deepEqual(EARBUDS_PCC_AXES, ["PCC_20-100Hz", "PCC_300-1kHz", "PCC_1.5k-4K", "PCC_6k-10kHz", "PCC_10.6kHz-15kHz"]);
  assert.equal(averagePccMetric(["Project", "PCC_20-100Hz"], [["A", "-0.5"], ["B", "0.5"], ["C", "1.2"], ["D", "N/A"]], "PCC_20-100Hz"), 0);
  assert.equal(averagePccMetric(["Project"], [["A"]], "PCC_20-100Hz"), null);
});

test("Earbuds radar keeps each selected project separate and combines only its own records", () => {
  const headers = ["Project", ...EARBUDS_PCC_AXES];
  const rows = [["A", "0.25", "0.5", "0.75", "1", "1"], ["B", "-0.25", "-0.5", "-0.75", "-1", "-1"], ["A", "0.75", "1", "0.75", "1", "1"], ["C", "", "", "", "", ""]];
  assert.deepEqual(pccProjectSeries(headers, rows), [
    { project: "A", values: [0.5, 0.75, 0.75, 1, 1] },
    { project: "B", values: [-0.25, -0.5, -0.75, -1, -1] },
    { project: "C", values: [null, null, null, null, null] },
  ]);
});
