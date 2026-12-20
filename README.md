# Scone

Scone converts Microsoft Flight Simulator (MSFS) scenery into scenery objects for FlightGear. It reads placement and model BGLs, resolves supported SimObjects and texture variants, repairs model geometry, and exports tiled glTF scenery.

Use only legally obtained scenery that you have permission to modify. Conversion does not grant permission to redistribute the original or converted assets.

## Get started

1. Download the release archive for your operating system and architecture from [GitHub Releases](https://github.com/naviat-dev/Scone/releases). Extract it and launch the packaged application. Release packages include the Node.js conversion runtime; you do not need to install Node.js separately.
2. Keep the source package's BGLs, textures, and SimObjects together under one input folder. Choose a root that includes both placement and model BGLs; Scone searches its subfolders. SimObjects need their configuration, model, and texture folders in their original layout.
3. Open Scone, read the disclaimer, and select **I Understand**.
4. Open **Settings**. Set a default output path and choose the terrain version used by your FlightGear installation. Add local FlightGear scenery roots if available, then select **Save settings**.
5. In **Current Conversions**, expand **Start a new conversion**. Enter or browse for the input and output folders, select **WS2** or **WS3**, and select **Run conversion**.

Scone creates the output folder if needed. Use a separate output folder from the source and allow space for models, textures, and downloaded terrain. Check your converted scenery in FlightGear: not every MSFS feature or material has a direct equivalent.

## Settings

| Setting | Purpose |
| --- | --- |
| **Default output path** | Suggested destination for new tasks; each task can use a different path. The default is `SconeOutput` in your home directory. |
| **Default terrain version** | WS2 or WS3; used as the initial selection for each new task. |
| **Maximum repair retries** | Number of attempts to repair model validation errors, from 0 to 100. Default: 3. |
| **Maximum texture resolution (pixels)** | Caps a texture's longest edge from 1 to 16384 pixels, preserving its aspect ratio. Default: 2048; textures are not upscaled. |
| **Local scenery paths** | FlightGear scenery roots shared by conversions. Use **Add path**, **Up**, **Down**, and **Remove** to manage their search order. Paths must exist when saved. |

Select **Save settings** to apply changes. **Reset** restores the last saved values in the form, not factory defaults. Settings are stored in `~/.scone/config.json`.

### Terrain and elevation

Select the same terrain version and local scenery roots that FlightGear uses. Terrain is used to calculate the elevation of above-ground placements; using different terrain can make objects sink or float. Scone searches configured roots in order, then its temporary cache. For WS2, roots can contain `Terrain_WS2` or `Terrain`; for WS3, `Terrain_WS3` is checked.

When terrain data is not available locally, Scone may download it from TerraSync and cache it in the system temporary directory under `scone`. An internet connection and free temporary disk space may therefore be needed. WS2 sampling uses the terrain mesh surface; an unavailable WS2 elevation is reported as an error rather than assumed to be sea level. WS3 also uses VPB height-field data when applicable.

## Conversions and cancellation

Scone runs one conversion at a time; additional tasks wait in the queue. Each card shows its input, output, terrain version, status, and progress weighted by source model size. Failed items count as processed, so a full progress bar does not guarantee every model succeeded.

- **Remove from queue** cancels a task that has not started.
- **Cancel and save progress** requests a stop and retains output already written. The current tile may be incomplete.
- **Cancel entirely** terminates the conversion process. It does **not** remove files already written; the current output can be incomplete.

Completed, failed, and cancelled tasks appear under **Previous Conversions**, with timestamps and any task-level error. Task history is kept only while Scone is running. Detailed conversion warnings and errors are written to the application's console; launch from a terminal when investigating a problem.

Scone scans placements and model data separately, then assembles objects per FlightGear tile. It can resolve supported SimObject model and texture variants, including `texture.cfg` fallback paths. Missing source models or textures are reported; verify the result even if the task completes.

## Output and installation

Output is written beneath the chosen destination:

```text
<output>/
  Objects/<10-degree-bucket>/<1-degree-bucket>/
    <tile>.stg
    <tile>.gltf
    <tile>.bin
    <textures>.DDS
```

The `.stg` places the tile's glTF scene, the `.bin` contains geometry, and DDS files contain textures. Scone currently exports glTF scenery; it does not offer an AC3D output selector. Use a FlightGear build with glTF scenery support.

Add the **output root** (the folder containing `Objects`) to FlightGear's scenery paths. Keep the generated files together and check scenery path order if another scenery package overrides the same area. Use a separate destination or back up existing output before converting again: generated tile files can be overwritten.

## Textures

DDS and KTX2 inputs reuse suitable smaller mip levels when possible. Otherwise, Scone decodes and resizes the image and generates mipmaps. Supported KTX2 BC1/BC2/BC3 textures are exported as legacy DXT1/DXT3/DXT5 DDS; BC7 and BC4/BC5 are decoded to uncompressed DDS. Unsupported formats or supercompression report errors, and decoded textures can use more disk space.

## Troubleshooting

- **No objects appear:** Check that the input root contains both placement and model BGLs, and that SimObject files are included. Check the console for missing files or model errors.
- **Objects sink or float:** Confirm the selected WS2/WS3 version and local scenery paths match FlightGear's active terrain. Check for terrain download or sampling errors, then reconvert and inspect the new output.
- **Textures are missing or incorrect:** Keep the package's texture and SimObject directories intact and check the console for missing files. Some MSFS materials or extensions may not convert exactly.
- **Conversion fails or only some objects appear:** Review **Previous Conversions** and the console. Individual models may fail even when the overall task finishes. Check free disk space and try adjusting **Maximum repair retries**.
- **FlightGear reports an unhandled DX10 texture format:** Reconvert with this version; existing exports are not modified automatically. Unsupported source formats still require attention.
- **A large conversion appears stalled:** Tile processing and terrain downloads can take time. Watch the task status and console, check memory and disk space, or try a smaller input package. The conversion runs in a separate Node.js process with an expandable heap.

## Build from source

Install Node.js 24 and npm, then run:

```sh
npm ci
npm start
```

Use `npm test` for the test suite, `npm run build` to compile, and `npm run package` to create a packaged app in `release/`. Packaging embeds a standalone Node.js runtime for the build machine's platform and architecture. CI builds Linux, Windows, and macOS x64/arm64 packages and publishes release archives from `main`.

See [LICENSE](LICENSE) for Scone's license.
