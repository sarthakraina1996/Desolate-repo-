# Span & Stone

A simple career and life game made with **Godot 4**. You graduate as a civil engineer, hunt for a job, prove yourself on a small footbridge, and work your way up to building the world's great bridges and dams. Every structure is drawn in the game as you design and build it.

Build well and your reputation grows: you get on TV, brands want you in their ads, and you get promoted. Cut corners and it goes the other way: collapses, scandals, losing your job, even arrest.

## How to run it

1. Install [Godot 4.3 or newer](https://godotengine.org/download) (the standard version, not .NET).
2. Open Godot. In the Project Manager choose **Import**, then select `span-and-stone/project.godot`.
3. Press **F5** (or the Play button).

There are no assets to download. Everything is drawn in code.

## The story

1. **University:** choose your name and specialization (Bridges, Dams or Generalist), then how you spend your final year. That choice sets your grade, your job chances and your starting stress.
2. **Job hunt:** apply to four firms. Each one is a gamble, and the City Public Works Department takes almost anyone.
3. **Prove yourself:** your first job is a small park footbridge.
4. **Career:** a job board of everyday projects, plus **14 landmark commissions based on real structures** that unlock as your level and reputation grow.

## Landmark projects

| Landmark | Type | Where |
|---|---|---|
| Lake Pontchartrain Causeway | Beam | Louisiana, USA |
| Fort Peck Dam | Embankment | Montana, USA |
| Sydney Harbour Bridge | Arch | Australia |
| Brooklyn Bridge | Suspension | New York, USA |
| Hoover Dam | Arch-gravity | Nevada / Arizona, USA |
| Forth Bridge | Cantilever | Scotland |
| Contra (Verzasca) Dam | Thin arch | Switzerland |
| Itaipu Dam | Buttress / hollow gravity | Brazil / Paraguay |
| Golden Gate Bridge | Suspension | San Francisco, USA |
| Millau Viaduct | Cable-stayed | France |
| Three Gorges Dam | Gravity | China |
| Chenab Rail Bridge | Arch | India |
| Akashi Kaikyo Bridge | Suspension | Japan |
| 1915 Canakkale Bridge | Suspension | Turkey |

Each one comes with a real fact about the structure. Using the same structure type as the real one earns extra media attention.

## How designing works

For each project you choose:

- **Structure type:** 6 bridge types (beam, truss, arch, cantilever, cable-stayed, suspension) and 5 dam types (embankment, gravity, buttress, thin arch, arch-gravity). They follow real engineering rules: bridge types have practical span limits, and dams depend on whether the valley is narrow or wide and on rock or soft soil.
- **Safety margin, construction pace and architecture** (utilitarian, elegant, iconic).
- Whether to take the contractor's "consulting fee", which puts money in your pocket but risks a scandal.

An engineering report shows site suitability, your chance of success, structural risk, cost against budget, and any site hazards (earthquakes, wind, deep water, shipping lanes, soft soil, remote sites) that you can handle once you learn the right skill.

During construction, events need your decision: storms, strikes, safety inspections, TV crews, bribes, a deck that starts to sway (remember Tacoma Narrows), villagers protesting a reservoir, and more.

The finished project is rated **Masterpiece, Success, Completed with defects, Troubled, Failed inspection, or Collapse**, and Channel 9 News reports it.

## Reputation, fame and the TV

- **Reputation** (from -100 to 100) is whether people trust your work. It drives promotions, which firms will hire you, and which landmarks you can take on. Below -30 you are demoted; below -60 you are fired.
- **Fame** (from 0 to 100) is how often you are on TV. At fame 25+ with a good reputation, brands offer paid ad campaigns. Some of those brands are dodgy, and advertising them costs you reputation. Talk shows invite you on. With a bad reputation you get hit pieces instead, and sponsors drop you.
- A news ticker runs along the bottom of the screen with headlines about you.

## Levels and skills

Projects earn XP. Each level gives you a skill point to spend on one of 18 skills, such as Arch Design, Steel Structures, Cable Dynamics, Suspension Systems, Seismic Design, Wind Tunnel Testing, Marine Foundations, Hydraulics, Arch Dam Theory, Mass Concrete, Public Speaking, Negotiation, Crisis PR and Leadership. Skills unlock new structure types, deal with site hazards, and open new choices in events.

## Life and money

Your salary depends on your job title (Junior Engineer up to Chief Engineer, or the founder of your own firm). Rent, your car, your lifestyle and your student loan come out every month. You can upgrade from your parents' spare room to a sky penthouse, buy a car (up to an Italian sports car), go on holiday to lower your stress, or donate to charity to repair your reputation. If stress gets too high you burn out.

## Endings

- **Retirement** (from age 50 or after 6 landmarks, and compulsory at 67): you get a legacy score and a title, from *Cautionary Tale* up to *Legend of Engineering*.
- **Bankrupt:** your bank balance falls below -$50,000.
- **Arrested:** enough corruption comes to light.

The game saves after every finished project, and you can also save from the side menu.

## Code layout

| File | What it is |
|---|---|
| `scripts/game_data.gd` | All content: structure types, landmarks, skills, careers, homes, vehicles, events, headlines |
| `scripts/game.gd` | Game state and rules (autoload `Game`): money, reputation, design scoring, construction, outcomes, saving |
| `scripts/structure_view.gd` | Draws every bridge and dam type, including construction progress and collapses |
| `scripts/main.gd` | All the screens and popups, built in code |
| `scenes/main.tscn` | The main scene |

New landmarks, events, skills or brands can be added by editing `game_data.gd`.
