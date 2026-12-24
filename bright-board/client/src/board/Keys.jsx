// Every key the board answers to, opened with the question mark.
import { Dialog } from '../ui/common.jsx';

const KEYS = [
  ['Writing', [['P', 'Pen'], ['H', 'Highlight'], ['E', 'Eraser'], ['S', 'Shapes. Again to choose one with the arrow keys'], ['T', 'Text'], ['V', 'Select'], ['L', 'Laser'], ['1 to 4', 'Ink colour'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['Ctrl S', 'Save on this device']]],
  ['On the board', [['Tab', 'Go to the board, its tools and the BR button'], ['N', 'Next item, read out'], ['Shift N', 'Item before'], ['Ctrl A', 'Select everything'], ['Enter', 'With Text: write. With Shapes: place the shape you chose, or a rectangle (Shift for an ellipse). With an item selected: edit it'], ['Arrows', 'Move what is selected, or the page. Shift for one step at a time'], ['+ and −', 'Resize what is selected, or zoom'], ['Delete', 'Remove what is selected'], ['Escape', 'Finish writing, or select nothing']]],
  ['BR button', [['Enter', 'Open the tools'], ['Arrows', 'Move it. Shift for bigger steps'], ['Home', 'Put it back in its corner'], ['Escape', 'Close the tools']]],
  ['View', [['F', 'Focus: only the board'], ['G', 'Search on Google for what is selected, or for words you type'], ['C', 'Cut out a sentence or a part of the page in use. There the arrows choose sentences, Enter puts them on the board'], ['Ctrl V', 'Put copied words or a picture on the board'], ['Space', 'Hold and drag to move the page'], ['?', 'This list']]],
];

export default function KeysDialog({ onClose }) {
  return (
    <Dialog title="Keyboard" wide onClose={onClose}>
      <div className="keys-list">
        {KEYS.map(([name, list]) => (
          <section key={name} aria-label={name}>
            <h3 className="h3">{name}</h3>
            <dl>{list.map(([k, what]) => <div key={k}><dt>{k.split(' ').map((p, i) => (/^(to|and)$/.test(p) ? <span key={i}> {p} </span> : <kbd key={i}>{p}</kbd>))}</dt><dd>{what}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
