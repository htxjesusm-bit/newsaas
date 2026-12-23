/**
 * Columns of public records that name a person. Agencies often publish a table as it is: with the staff member who drew
 * or checked each record, the crew, the resident who adopted a storm drain, or a parcel map joined to it, with the
 * property owner's name and mailing address. None of that describes the utility, so none of it is passed on.
 * Who owns, maintains or operates the asset is a fact about it and stays.
 */

/** Who did something to the record or the asset ("LASTMODBY", "Cleaned_By", "InstalledBy"). */
const DONE_BY = /by(_?\d+)?_?$/;
/** Agencies and firms: who owns, maintains, operates, supplies, paid for, designed or built it ("ServicedBy" names a worker). Also "standby" pumps. */
const AGENCY_BY = /(own\w*|maint\w*|main|manag\w*|operat\w*|power\w*|powr|fed|served|suppl\w*|provid\w*|leased|fund\w*|paid|regulat\w*|constr\w*|const|design\w*|develop\w*|manufac\w*|built|blt|annexed|carried|below|stand|near|(^|_)(man|mnt\w*|mant))_?by(_?\d+)?_?$/;
const STAFF = new RegExp([
  '(editor|creator|author|digitizer|drafter|collector|survey[oe]r|inspector|technician|foreman|supervisor|reviewer|assignee|requ?est[oe]r|complainant|claimant|caller)(_?(name|nam|id|initials|manual|\\d+))?_?$',
  '(creat|edit|modif|updat|chang|last|sys|gps|enter|add|assign|mobile|record|status|realign|review)\\w*_?user', '^(\\w_|usr_?|user_?)?(user|usr)(_?(id|name|init|added|modif\\w*))?_?$', '^mod_?user$', 'user_?alias', '^u_?name$',
  '(insp\\w*|creat\\w*|edit\\w*|updat\\w*|digi|manager|_ed)_?name$', '^name_?(lastmod|created)', 'contact(?!_?(volt|tank|basin|chamber|type|time))',
  '^who|_who$|(verif|check|enter|collect)\\w*who$',
  // Shapefiles cut long names short: last_edited_user, created_user.
  '^(last_edite|created_us|creator_na|editor_nam)$',
  '(?<!s)crew', '(^|_)staff', '(^|_)(tech|personn?el|employee)(_?(name|id))?$', '(staff|techname|personn?el|employee_?name|person_?name|initials)$',
  'adopter|adopted_?by|adoptname', '^(first|last|middle)_?name$|^lname$', '(^|_)signed_?by',
].join('|'));
/** The owner of the land, not of the asset. */
const PROPERTY = /(prop(erty)?|land|home|assessor|easement|non_?city|private)_?owner(?!ship|_?side)|tax_?payer|landlord|grant[eo][er]|applicant|plumber|install?er(n|_?name)?_?$|deed_?(own|hold)|^(res)?own(er)?_?nam?\d/;
/** An address beside an owner says that the owner is the property's: an agency's own assets need no mailing address. */
const OWNER_ADDRESS = /(^|_)own(er)?s?_?(ad?dr\w*|adr\w*|zip\w*|plus_?4|cntry|country|cont|street|city$|state$)|(^|_)own(er_?|_)(st|stat)$|^ownst$|(^|_)mail(ing)?_?(ad?dr\w*|adr\w*|na?m\w*|city|stat?e?|zip\w*|to)$/;
const OWNER_NAME = /(^|_)(res)?own(er)?s?(_?(na?me?|occ))?_?\d*_?$|^name_?\d_?$/;

type Kind = 'person' | 'address' | 'owner' | '';
const known = new Map<string, Kind>();
/** What a column says about people. Column names repeat on every record of a layer, so each is read once. */
function kindOf(column: string): Kind {
  const had = known.get(column); if (had !== undefined) return had;
  const k = column.replace(/^.*\./, '').toLowerCase();
  const by = DONE_BY.test(k) && (!AGENCY_BY.test(k) || /(^|_)la?st/.test(k));
  const kind: Kind = OWNER_ADDRESS.test(k) ? 'address' : by || STAFF.test(k) || PROPERTY.test(k) ? 'person' : OWNER_NAME.test(k) ? 'owner' : '';
  if (known.size > 50_000) known.clear();
  known.set(column, kind);
  return kind;
}
/** The columns of a record that may be passed on. */
export function withoutPeople(columns: string[]): string[] {
  const parcel = columns.some((c) => kindOf(c) === 'address');
  return columns.filter((c) => { const k = kindOf(c); return k === '' || (k === 'owner' && !parcel); });
}
