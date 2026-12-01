// Tree-shaken chart.js registration. Only the controller, elements, scales and tooltip the admin charts use are
// registered, so the bundle carries those and nothing else from chart.js.
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

export { Chart };
