# Configure your machine

How to get from this sample to your own machine. You need no object-oriented programming for it:
you fill in lists and write normal IF / CASE code.

1. [Coming from Rockwell](#1-coming-from-rockwell)
2. [Run the sample first](#2-run-the-sample-first)
3. [Plan your modules](#3-plan-your-modules)
4. [Choose the modules of a machine](#4-choose-the-modules-of-a-machine)
5. [Build your first module](#5-build-your-first-module)
6. [Create your own events](#6-create-your-own-events)
7. [Link the inputs and outputs](#7-link-the-inputs-and-outputs)
8. [Test a module](#8-test-a-module)
9. [When something does not work](#9-when-something-does-not-work)
10. [What is not included yet](#10-what-is-not-included-yet)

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
| Alias tag to an I/O point    | `PartSensor AT %I* : BOOL;` and a link, see chapter 7              |
| ALMD, alarm messages         | Events: one list, and `RaiseEvent(...)`, see chapter 6             |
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

| Module | Number | On every machine? | Components | Starting is done when | Error (aborts this module) | Critical (aborts everything) | Hold (operator) | Suspend (waits) |
|--------|--------|-------------------|------------|-----------------------|----------------------------|------------------------------|-----------------|-----------------|
| Infeed | 1      | yes               | 1 belt     | belt is at speed      | motor overload             | none                         | part jammed     | hopper empty    |
|        |        |                   |            |                       |                            |                              |                 |                 |
|        |        |                   |            |                       |                            |                              |                 |                 |

**The number is fixed.** Labeler is number 3 on every machine, even where module 2 does not exist.
Do not reuse a number. 20 numbers are available (`MAX_MODULES` in `MachineData`).

Which reaction fits?

| The problem                                         | Write in `Monitoring`              | Continues                   |
|-----------------------------------------------------|------------------------------------|-----------------------------|
| The whole machine is in danger                      | `RaiseEvent(Module, ...);` with severity `Critical` | after Clear, Reset, Start |
| Only this module is broken                          | `RaiseEvent(Module, ...);` with severity `Error` | after Clear, Reset, Start of this module |
| The machine has to stop                             | `Module.StopRequest := TRUE;`      | after Reset, Start          |
| The operator has to do something                    | `Module.HoldRequest := TRUE;`      | after Unhold                |
| It solves itself, e.g. no material                  | `Module.SuspendRequest := TRUE;`   | automatically               |
| Production is finished                              | `Module.CompleteRequest := TRUE;`  | after Reset, Start          |

All of them act on the **whole machine**, except `Error`: it stops only its own module, see chapter 6.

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
    RaiseEvent(Module, TC_EVENTS.MachineEvents.CylinderFault, Stopper.FaultText);
END_IF

IF Press.Fault THEN
    RaiseEvent(Module, TC_EVENTS.MachineEvents.CylinderFault, Press.FaultText);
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

## 6. Create your own events

An event is a message for the operator, like an ALMD in Studio 5000. It can also abort the machine.
All texts are in one list, so they are easy to find, to change and to translate.

**Step 1. Add it to the list.** In XAE open **SYSTEM > Type System > Events_Machine**. Add an event to
the class `MachineEvents` and save. Use the editor of XAE and not a text editor, otherwise TwinCAT may
keep the old list:

| Field        | Example                | Meaning                                                      |
|--------------|------------------------|--------------------------------------------------------------|
| Name         | `GlueEmpty`            | The name in the code. No spaces                              |
| ID           | 5                      | Every event has its own number                               |
| Display text | `Glue tank is empty`   | What the operator reads                                      |
| Severity     | `Error`                | **Decides what happens**, see below                          |

**Step 2. Raise it.** In `Monitoring` of your module:

```
IF GlueEmpty THEN
    RaiseEvent(Module, TC_EVENTS.MachineEvents.GlueEmpty);
END_IF
```

Call it as long as the problem exists. Nothing has to be declared or reset.

**Step 3. Build and activate the configuration**, so that the controller gets the new text.

### The severity decides

```mermaid
flowchart TD
    A["A problem exists<br/>Monitoring calls RaiseEvent"] --> B["The event is logged"]
    B --> S{"Severity?"}
    S -->|"Warning, Info, Verbose"| W["Only shown<br/>Everything keeps running"]
    S -->|"Error"| E["Only this module aborts<br/>The machine goes on without it"]
    S -->|"Critical"| C["The whole machine aborts<br/>and all its modules"]
    W --> W2["Goes away by itself"]
    E --> E2["Operator clears the module"]
    C --> C2["Operator clears the machine"]
    E2 --> Q{"Problem gone?"}
    C2 --> Q
    Q -->|"no"| A
    Q -->|"yes"| R["Reset and Start"]

    classDef warning fill:#fff3bf,stroke:#b08900,color:#222222
    classDef error fill:#ffd8a8,stroke:#d9480f,color:#222222
    classDef critical fill:#ffc9c9,stroke:#c92a2a,color:#222222
    class W,W2 warning
    class E,E2 error
    class C,C2 critical
```

|                                  | Warning, Info, Verbose | Error          | Critical       |
|----------------------------------|------------------------|----------------|----------------|
| Shown in the logged events       | yes                    | yes            | yes            |
| Sets `Module.Fault`, `FaultText` | no                     | yes            | yes            |
| This module                      | keeps running          | **aborts**     | **aborts**     |
| Machine and all other modules    | keep running           | keep running   | **abort**      |
| Goes away                        | by itself              | after Clear    | after Clear    |

So you decide for every event whether it stops everything or only one module. To change your mind, change
the severity in the list. The code stays the same.

> Ask yourself: can the other modules run into something, or damage something, when this module suddenly
> stands still? Then it is `Critical`.

### Step by step: the belt of the Infeed is overloaded

`BeltOverload` is an `Error`. One scan is 10 ms.

1. **Scan 1, raised.** `Monitoring` of the Infeed calls `RaiseEvent`. This sets `Module.Fault`. At the end of
   `MAIN`, `UpdateEvents` sends the event to the event logger, with "Infeed" as its source.
2. **Scan 2, the module aborts.** The Infeed goes to `Aborting` and **your method `Aborting` runs**. When it
   returns `TRUE`, the module goes to `Aborted`.
3. **Scan 3, the machine reacts.** It leaves the Infeed out and goes on. The Outfeed keeps running.

If it were `Critical`, the machine would abort in scan 3 and send Abort to all other modules.

### How it is cleared

1. The operator presses Reset, which sends Clear: at the module after an `Error`, at the machine after a
   `Critical`.
2. The module goes to `Clearing`. This deletes the fault and releases the event.
3. If the problem still exists, `Monitoring` raises it again and the module aborts again.
4. If it is gone, the module goes to `Stopped`. Reset and Start bring it back.

### What to watch for

- **An abort does not switch off anything by itself.** Only your method `Aborting` does. A motor you forget
  there keeps running.
- **`Monitoring` and the components keep running** while the module is aborted.
- **Keep calling `RaiseEvent` as long as the problem exists.** It is logged only once. A warning disappears
  as soon as you stop calling it.
- **`FaultText` keeps the first fault.** Only a `Critical` replaces it. All others are in the logged events.

### What happens after an `Error`

1. The module aborts. The machine and all other modules go on. `Hmi.Modules[n].LeftOut` becomes `TRUE`.
2. The machine does not wait for this module any more, and ignores its Hold, Suspend and Complete requests.
   `StopRequest` still stops the machine.
3. The operator brings it back, in one of two ways:
   - **While the machine runs:** the buttons of this module are now active. Reset (clears), Reset, Start.
     When it is in `Execute`, the machine leads it again.
   - **With the machine:** Stop, Reset, Start. The Reset of the machine also clears the module.
4. If the fault still exists, the module aborts again and stays left out.

A module that is left out can only run while the machine is in `Execute`. When the machine stops or holds,
the module stops as well.

> Other modules keep moving while the operator works on the aborted one. Protect the people with safety
> hardware.

### Events of the machine

Something that belongs to no module, e.g. the air supply, is raised for the machine itself. Write it in
`MAIN`, before `UpdateEvents();`:

```
RaiseEvent(Machine, TC_EVENTS.MachineEvents.AirPressureLow);
```

Here `Error` and `Critical` both abort everything.

### Details in the text

Write `{0}` where the detail belongs, e.g. `Cylinder fault: {0}`, and pass it as third value:

```
RaiseEvent(Module, TC_EVENTS.MachineEvents.CylinderFault, Stopper.FaultText);
```

The same event in the same module is shown only once. If both cylinders of the labeler fail together, the
operator reads the detail of the first one. Make two events if you need to see both.

### Where the events are shown

- XAE: **View > Other Windows > TwinCAT Logged Events**
- HMI: `Hmi.Modules[n].FaultText` shows why a module aborted, `Hmi.Machine.FaultText` why the machine aborted.
  After an `Error` only the module has a text, because the machine is fine. Show both on the screen

### More than one list

You can make one list per module. Add an event class in the type system: it appears in the code as
`TC_EVENTS.YourClass`. Up to 100 different events can be used (`EventData.MAX_EVENTS`).

---

## 7. Link the inputs and outputs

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

## 8. Test a module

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
- [ ] **Error** in this module: the others go on, and the operator can restart it alone
- [ ] **Critical** in this module: everything stops
- [ ] The machine runs with this module set to `FALSE` in `MachineConfig`

---

## 9. When something does not work

Look at `Hmi.Machine.FaultText`, `Hmi.Modules[n].FaultText` and the logged events first.

| What you see                                     | Reason                                                                                  |
|--------------------------------------------------|-----------------------------------------------------------------------------------------|
| Stays in `Aborting`                              | A module is installed but not registered in `MAIN`, or two modules have the same `Id`    |
| Stays in `Starting`, `Resetting`, ...            | Its method never becomes `TRUE`. Find the module whose `Hmi.Modules[n].CurrentState` is different |
| Aborts again right after `Clear`                 | The fault still exists. After an `Error` only the module aborts again, the machine can run without it |
| Aborts with "Clearing takes too long"            | A module does not finish `Clearing` within 5 s                                          |
| Goes to `Suspended` or `Held` on its own         | A module requests it. In the sample: hopper empty, part jammed                          |
| "initialized successfully" is missing            | Not installed, not registered, or a fault was raised in `Initialize`                     |
| The buttons of a module do nothing               | Only active in Manual or Maintenance while the machine is in `Execute`, or after the module has aborted alone |
| The machine runs, but one module stands still    | It is left out after an `Error`: look at `Hmi.Modules[n].LeftOut` and `FaultText`, see chapter 6 |
| A module that was restarted stops again at once  | The machine is not in `Execute`                                                         |
| An event aborts only its module                  | Its severity is `Error`. For the whole machine it has to be `Critical`                   |
| The mode does not change                         | Only possible in `Stopped` or `Aborted`                                                 |
| A change in `MachineConfig` has no effect        | Restart the PLC                                                                         |
| A component does nothing                         | `Register(...)` is missing in `Initialize`, or `SUPER^.Cyclic();` in its `Cyclic`        |
| Something stays switched on                      | No state switches it off, see chapter 1                                                 |
| Pressing Stop aborts the machine                 | It was already stopped. A second Stop aborts                                            |
| An event does not abort                          | Its severity is only `Warning`, `Info` or `Verbose`                                     |
| `TC_EVENTS.MachineEvents.xyz` is unknown         | Save the event list, then build again                                                   |
| `FaultText` only says "Event 5"                  | The controller has no text for it: activate the configuration. Then look at `EventData.LastError` |
| No logged events at all                          | Look at `TraceSettings.LastError` and `TraceSettings.Dropped`                           |

---

## 10. What is not included yet

- **Safety.** Emergency stop and guard doors have to be added with TwinSAFE.
- **Handing over parts** between two modules. There is no standard for it yet.
- **I/O and drives.** The project has no hardware configured.
- **HMI screens.** The data is ready (`Hmi`), the screens are not.
