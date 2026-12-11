# Configure your machine

How to get from this sample to your own machine. You need no object-oriented programming for it:
you fill in lists and write normal IF / CASE code.

1. [Coming from Rockwell](#1-coming-from-rockwell)
2. [Run the sample first](#2-run-the-sample-first)
3. [Plan your modules](#3-plan-your-modules)
4. [Choose the modules of a machine](#4-choose-the-modules-of-a-machine)
5. [Build your first module](#5-build-your-first-module)
6. [Link the inputs and outputs](#6-link-the-inputs-and-outputs)
7. [Test a module](#7-test-a-module)
8. [When something does not work](#8-when-something-does-not-work)
9. [What is not included yet](#9-what-is-not-included-yet)

> **Status:** the code compiles, but it has not been tested on a controller yet.
> Do the first tests without drives and air.

---

## 1. Coming from Rockwell

| Rockwell                     | Here                                                               |
|------------------------------|--------------------------------------------------------------------|
| Controller-scoped tags       | Global variables: `MachineData`, `Hmi`                             |
| UDT                          | A structure in the folder `DUT`                                    |
| Add-On Instruction           | A function block, e.g. `Belt`                                      |
| The backing tag of an AOI    | A variable of that type: `InfeedBelt : Belt;`                      |
| Periodic task                | `PlcTask`, every 10 ms                                             |
| MainRoutine                  | `MAIN`                                                             |
| Routine, called with JSR     | A method. The state methods are called for you                      |
| Alias tag to an I/O point    | `PartSensor AT %I* : BOOL;` and a link, see chapter 6              |
| ONS                          | `R_TRIG`                                                           |
| TON                          | `TON`                                                              |
| Download                     | Activate Configuration, then Login                                 |
| Online edit                  | Online Change                                                      |

### Two things that work differently from a rung

**A value stays until you change it.** An OTE switches off when its rung is false. An assignment in a
state method does not: it keeps its value after the state is left.

```
// Starting
InfeedBelt.Run := TRUE;     // still TRUE in Execute, and in every other state ...

// Stopping
InfeedBelt.Run := FALSE;    // ... until somebody switches it off
```

So everything you switch on has to be switched off in `Aborting`, `Stopping`, `Holding`, `Suspending`
and `Completing`, unless it should keep running there.

**A timer needs to be called in every scan.** A state method only runs in its state, so a timer in it
stops in the middle. Call timers in `Monitoring` and only ask for the result in the state.
`OutfeedModule` shows how (`RunEmptyTimer`).

---

## 2. Run the sample first

It needs no I/O. Use a test controller, not a machine.

1. Open `ModularSystem.sln`.
2. Choose your controller as the target system.
3. **SYSTEM > Real-Time > Read from Target**, then choose a core. The saved settings belong to the PC
   on which the sample was written and will not fit yours.
4. Build. There must be no errors.
5. Activate the configuration, log in and start the PLC.
6. Open **View > Other Windows > TwinCAT Logged Events**. You should see:

   ```
   Module Machine initialized successfully
   Module Infeed initialized successfully
   Module Outfeed initialized successfully
   ```

7. Open `HMI/Hmi` online. Write these values to `Hmi.Machine.StateCommand`, one after the other, and
   watch `Hmi.Machine.CurrentState`:

   | Write   | The machine goes to                               |
   |---------|---------------------------------------------------|
   | (none)  | `Aborted`. This is normal after power-up          |
   | `Clear` | `Stopped`                                         |
   | `Reset` | `Idle`                                            |
   | `Start` | `Execute`, after about 2 s: the belts have to start |
   | `Stop`  | `Stopped`                                         |

```
            Clear               Reset            Start
  Aborted ---------> Stopped ---------> Idle ---------> Execute
     ^                  ^                                  |
     |                  +-------------- Stop --------------+
     +---- Abort, or a fault: from every state
```

`Hold` and `Suspend` pause the machine in `Execute`. `Complete` ends production.

---

## 3. Plan your modules

Do this on paper before you write code. Something is a module if you answer yes to most of these:

- Are there machines without it?
- Can it be started, stopped and tested alone?
- Does it have its own motors, valves and sensors?

Smaller things, like one cylinder or one belt, are **components**. A module owns them.

Copy this table and fill in one line per module. The first line shows how it looks for the sample.

| Module | Number | On every machine? | Components | Starting is done when | Fault (abort) | Hold (operator) | Suspend (waits) |
|--------|--------|-------------------|------------|-----------------------|---------------|-----------------|-----------------|
| Infeed | 1      | yes               | 1 belt     | belt is at speed      | motor overload| part jammed     | hopper empty    |
|        |        |                   |            |                       |               |                 |                 |
|        |        |                   |            |                       |               |                 |                 |

**The number is fixed.** Labeler is number 3 on every machine, even where module 2 does not exist.
Do not reuse a number. 20 numbers are available (`MAX_MODULES` in `MachineData`).

Which reaction fits?

| The problem                                         | Write in `Monitoring`              | Continues                   |
|-----------------------------------------------------|------------------------------------|-----------------------------|
| Something is broken or may break                    | `SetFault(Module, 'Text');`        | after Clear, Reset, Start   |
| The machine has to stop                             | `Module.StopRequest := TRUE;`      | after Reset, Start          |
| The operator has to do something                    | `Module.HoldRequest := TRUE;`      | after Unhold                |
| It solves itself, e.g. no material                  | `Module.SuspendRequest := TRUE;`   | automatically               |
| Production is finished                              | `Module.CompleteRequest := TRUE;`  | after Reset, Start          |

Every one of them acts on the **whole machine**.

> Abort is not a safety function. Emergency stop and guard doors need safety hardware (TwinSAFE).

---

## 4. Choose the modules of a machine

All machines share one project. Only one block is different: `Machine/MachineConfig`.

```
//              Module              Name        Does this machine have it?
ConfigureModule(ModuleId.Infeed,    'Infeed',   TRUE);
ConfigureModule(ModuleId.Outfeed,   'Outfeed',  FALSE);      // this machine has no outfeed
```

1. Write `TRUE` or `FALSE` behind each module.
2. Disable the terminals this machine does not have: in the I/O tree, right-click, **Disable**.
   `MachineConfig` does not do that.
3. Restart the PLC. The list is only read at start-up.

A module that is not installed is not called at all, and neither are its components. The HMI hides it
with `Hmi.Modules[n].Installed`.

---

## 5. Build your first module

Example: a labeler. A stopper holds the part, a press puts the label on, the stopper lets it go.

**Step 1. Give it a number.** In `DUT/ModuleId`:

```
    Infeed  := 1,
    Outfeed := 2,
    Labeler := 3
```

**Step 2. Copy `Modules/ModuleTemplate`** and name the copy `LabelerModule`.
Delete the state methods you do not need: the state is then simply passed through.

**Step 3. Declare what it consists of:**

```
// Stops a part, presses a label on it and lets the part go.
FUNCTION_BLOCK LabelerModule EXTENDS PackMLModule
VAR
    // ---- Components ----
    Stopper     : Cylinder := (Name := 'Stopper');
    Press       : Cylinder := (Name := 'Press', MoveTimeout := T#1S);

    // ---- Inputs ----
    PartSensor  AT %I* : BOOL;
    LabelsEmpty AT %I* : BOOL;

    // ---- Internal ----
    WorkStep    : UDINT;
END_VAR
```

**Step 4. Fill in the methods.** This is the whole module:

`Initialize`: once at start-up. Forget this and the components are never called.

```
Register(Stopper);
Register(Press);
```

`Monitoring`: in every scan, in every state.

```
IF Stopper.Fault THEN
    SetFault(Module, Stopper.FaultText);
END_IF

IF Press.Fault THEN
    SetFault(Module, Press.FaultText);
END_IF

// No labels: wait, and continue as soon as there are new ones
IF LabelsEmpty THEN
    Module.SuspendRequest := TRUE;
END_IF
```

`Resetting`: get ready. Write `TRUE` to the name of the method when the work is done.

```
WorkStep := 0;
Stopper.Retract();
Press.Retract();
Resetting := Stopper.Retracted AND Press.Retracted;
```

`Execute`: production.

```
CASE WorkStep OF
    0:  // Wait for a part
        IF PartSensor THEN NextStep(WorkStep); END_IF

    10: // Stop the part
        IF Stopper.Extend() THEN NextStep(WorkStep); END_IF

    20: // Press the label on
        IF Press.Extend() THEN NextStep(WorkStep); END_IF

    30: // Back up
        IF Press.Retract() THEN NextStep(WorkStep); END_IF

    40: // Let the part go
        IF Stopper.Retract() THEN NextStep(WorkStep); END_IF

    50: // Wait until it is gone
        IF NOT PartSensor THEN SetStep(WorkStep, 0); END_IF
END_CASE
```

`Aborting`: switch everything off.

```
Stopper.Off();
Press.Off();
Aborting := TRUE;
```

> **Why `WorkStep` and not `Module.Step`?** `Module.Step` goes back to 0 whenever the state changes. That
> is right for `Resetting` or `Starting`. In `Execute` it would start again after every Hold or Suspend
> and label the same part twice.

**Step 5. Tell the machine about it.** In `MAIN`:

```
    Labeler   : LabelerModule := (Id := ModuleId.Labeler);     // declaration
```
```
    Manager.Register(Labeler);                                 // below the other Register lines
```

**Step 6. Switch it on.** In `Machine/MachineConfig`:

```
ConfigureModule(ModuleId.Labeler,   'Labeler',  TRUE);
```

**Step 7. Build and restart the PLC.** The logged events must now show
`Module Labeler initialized successfully`.

### Remove the sample modules

When your own modules work, delete Infeed and Outfeed in these four places: `MAIN` (declaration and
`Register`), `MachineConfig`, `ModuleId`, and the folder `Modules`. Your own modules keep their
numbers. `Hmi.InfeedPartCount` can go as well.

---

## 6. Link the inputs and outputs

A variable with `AT %I*` is an input, one with `AT %Q*` is an output. They belong to the module or
component, so each belt brings its own.

1. Build. Only then the variables appear in the tree under **PLC > PLC Instance**.
2. Open `PlcTask Inputs` or `PlcTask Outputs`. The name shows where a variable belongs:
   `MAIN.Infeed.InfeedBelt.Motor`.
3. Double-click it, **Linked to...**, choose the channel of the terminal.
4. Activate the configuration.

An input that is not linked is `FALSE`. In the sample `TRUE` means there is a problem (`Overload`,
`HopperEmpty`). If your contact is normally closed, turn it around in the code: `NOT Overload`.

---

## 7. Test a module

In Manual the machine does not lead the modules, so you can operate each one alone.

1. Machine in `Stopped`.
2. Write `3` to `Hmi.Machine.ModeCommand`. `CurrentMode` becomes 3 for the machine and all modules.
   (1 = Production, 2 = Maintenance, 3 = Manual)
3. `Reset` and `Start` the machine. Nothing moves yet.
4. Now operate the module: write `Reset`, then `Start` to `Hmi.Modules[3].StateCommand`.

Check for every module:

- [ ] Starts and reaches `Execute`
- [ ] **Stop** while it works: everything switches off
- [ ] **Abort** while it works: everything switches off
- [ ] Every fault: cause it, read `FaultText`, remove it, `Clear`. Does the machine run again?

Then in Production, because these do not exist in Manual:

- [ ] **Hold** and **Unhold** in the middle of a part
- [ ] **Suspend**: it continues by itself when the reason is gone
- [ ] **Complete**
- [ ] The machine runs with this module set to `FALSE` in `MachineConfig`

---

## 8. When something does not work

Look at `Hmi.Machine.FaultText` and the logged events first.

| What you see                                     | Reason                                                                                  |
|--------------------------------------------------|-----------------------------------------------------------------------------------------|
| Stays in `Aborting`                              | A module is installed but not registered in `MAIN`, or two modules have the same `Id`    |
| Stays in `Starting`, `Resetting`, ...            | Its method never becomes `TRUE`. Find the module whose `Hmi.Modules[n].CurrentState` is different |
| Aborts again right after `Clear`                 | The fault still exists                                                                  |
| Aborts with "Clearing takes too long"            | A module does not finish `Clearing` within 5 s                                          |
| Goes to `Suspended` or `Held` on its own         | A module requests it. In the sample: hopper empty, part jammed                          |
| "initialized successfully" is missing            | Not installed, not registered, or `SetFault` was called in `Initialize`                  |
| The buttons of a module do nothing               | Only active in Manual or Maintenance while the machine is in `Execute`                   |
| The mode does not change                         | Only possible in `Stopped` or `Aborted`                                                 |
| A change in `MachineConfig` has no effect        | Restart the PLC                                                                         |
| A component does nothing                         | `Register(...)` is missing in `Initialize`, or `SUPER^.Cyclic();` in its `Cyclic`        |
| Something stays switched on                      | No state switches it off, see chapter 1                                                 |
| Pressing Stop aborts the machine                 | It was already stopped. A second Stop aborts                                            |
| No logged events at all                          | Look at `TraceSettings.LastError` and `TraceSettings.Dropped`                           |

---

## 9. What is not included yet

- **Safety.** Emergency stop and guard doors have to be added with TwinSAFE.
- **Handing over parts** between two modules. There is no standard for it yet.
- **I/O and drives.** The project has no hardware configured.
- **HMI screens.** The data is ready (`Hmi`), the screens are not.
