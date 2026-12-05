{
"turns": 200,
"firstFrameMs": 0,
"renderRate": 0,
"clientIdleBytes": 16785408,
"clientPeakBytes": 16789504,
"kernelGrowthBytes": 0,
"source": "self-check",
"recordedAt": "2026-12-05T01:11:30.955Z",
"platform": "win32"
}

Notes: firstFrameMs and renderRate are placeholders until the PTY driver exists. clientIdleBytes and clientPeakBytes come from process.memoryUsage().rss because this host is win32 and has no /proc/<pid>/status. The Linux branch parses VmRSS and is unit tested. No optimization was done before this baseline.
