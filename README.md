# ModularSystemSample

Base code for a modular machine in TwinCAT 3. The machine and every module run on PackML.
Not every machine has every module: one list decides what is installed.

## Documentation

**Open [docs/index.html](docs/index.html) in your browser.** Double-click the file, it needs no internet.

> On GitHub, a click on the link only shows the source code of the page. Download the project and open the
> file from there.

It explains step by step:

- how to run the sample on a test controller
- how to plan your modules, build the first one and choose what a machine has
- how to create events that abort a module or the whole machine
- what to do when something does not work

## Quick start

1. Open `ModularSystem.sln` and build.
2. Follow chapter 2 of the documentation, "Run the sample first".

The code has been tested with the simulation on a TwinCAT PC, but not on a real machine yet.
