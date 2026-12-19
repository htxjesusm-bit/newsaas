/** Stormwater carried in the open: ditches, swales and lined channels an agency keeps as part of its drainage. Drawn on
 * the ground under their own name, never as a pipe. Natural water and irrigation are not drainage works. */
export const OPEN_DRAIN = 'Open drainage channel';
export const openDrain = (name: string, service: string): boolean => {
  const w = (s: string) => ` ${s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^A-Za-z]+/g, ' ').toLowerCase()} `, t = w(name), s = w(service);
  return / (open ?(channels?|drains?|drainage|conveyances?)|ditch(es)?|swales?|channels?|surface (channels?|drains?)) /.test(t) && / (storm ?(water)?|sw|drain(s|age)?|ditch(es)?|swales?|ms ?4) /.test(`${t}${s}`)
    && !/ (natural|streams?|creeks?|rivers?|irrigation|canals?|acequias?|gaps?|proposed|planned|future|inspect\w*|clean\w*|maint\w*|roads?|trails?|centerlines?|direction|areas?|study|floodway|navigation|easements?|points?|projects?|potential|possible|rehab|curb|improv\w*|cad|history) /.test(t) && !/ (sanitary|wastewater|sewer collection|irrigation|proposed|navigation|cip|wetlands?) /.test(s);
};
