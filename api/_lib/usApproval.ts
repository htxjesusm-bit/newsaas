/**
 * Rules that decide whether a public utility layer found by the nationwide scan may be listed, and with what review
 * state. Pure functions: the scan (scripts/build-us-catalog.mts) applies them and keeps the reasons.
 *
 *   approved  official publisher (city, county, state, utility district), stated terms that allow use, real records
 *   pending   official publisher, but no terms stated: shown as "not reviewed", exactly like layers found live
 *   null      not listed: publisher not shown to be official, terms that forbid or limit use, or a failed check
 *
 * "Approved" is about the publisher and its terms. It never means a location was verified in the field.
 */
import { septicNoun } from './septic.js';
import { osp } from './ospAssets.js';
import { english, headings, SAN_PLACE } from './gisFetch.js';
import { PLACE_ORGS } from './placeOrgs.data.js';
import { OPEN_DRAIN, openDrain } from './openDrain.js';
import { REUSE_FORBIDDEN } from './engine/discovery.js';

const GOV_HOST = /(\.gov|\.mil|\.(state|co|ci|city|county|town|village|borough|twp)\.[a-z0-9-]+(\.[a-z]{2})?\.us|\.[a-z]{2}\.us)$/i;
/** A city, town, village or county's own web address under its own name: gis.cityofwestsacramento.org. */
const OWN_NAME_HOST = /(^|\.)(cityof|townof|villageof|countyof|boroughof)[a-z-]{3,}\.(org|com|net|info)$/i;
const GOV_NAME = /\b(city|town|township|village|borough|county|parish|state|commonwealth|municipal(ity)?|metropolitan|consolidated government|metro government|department of|public works|public utilit(y|ies)|utilit(y|ies) (district|authority|commission|department|board)|water (district|authority|department|utility|utilities|works|board|commission|agency|service)|sewer(age)? (district|authority|board)|sanita(ry|tion) district|drainage district|flood control|conservancy district|council of governments|regional planning|reclamation district|development (district|council)|(water|sewer|wastewater|utility|utilities)( (and|&) \w+)* (commission|district|authority|department|board|services?|utility)|city and county|MUD|PUD|WSD|GIS (department|division|office))\b/i;
/** Servers of cities, counties and utilities on .org, .com and .net addresses, each read and confirmed by hand. */
const AGENCY_HOSTS = new Set(('gis.washingtoncity.org maps.shawneeok.org gis.miottawa.org arcgisnew.tohowater.com mcsefv.medinaco.org gis.windsorgov.com gis.vailgov.com gismap.mcallen.net hallgis.hallcounty.org www.mymanatee.org arcserver.ghid.org gis.sgcity.org gisdextweb1.hillsboroughcounty.org gis.dickinsongov.com gisportal.indepmo.org maps.vbartlett.org maps.canton-mi.org maps.mpsutility.com svr.tigardmaps.com gis2.solonohio.org maps.semswa.org gis.algonquin.org maps.epwu.org breccia.ccrfcd.org tfportal.tfid.org gis.nixa.com:6443 gis.lansdale.org maps.lexsc.com gis.cityofpa.us maps.nwwsd.org '
  + 'services.wvgis.wvu.edu mapservices.pasda.psu.edu maps.lacity.org www.portlandmaps.com geo.sandag.org gis.marionfl.org geomaps.saginaw-mi.com powaygis.poway.org gis.helixwater.org gis.mansfieldcity.com gis.lrwu.com gis.cityoftyler.net gis.cupertino.org '
  + 'maps.washco-md.net gis.oceansideca.org gis.coawi.org ocgis.com www.ocgis.com external25-gis.gjcity.org gis.titusville.com gis.ocalafl.org gis.greeleygov.com maps.cityofaspen.com geo.forsythco.com gis.cityofames.org gis.aacounty.org '
  + 'maps.bouldercounty.org gis.achdidaho.org gismo.spokanecounty.org pub.sagis.org gisweb.charlottesville.org webgis.bgky.org geo.vbgov.com maps.minotnd.org maps.cityofmadison.com portal.greenvilleillinois.com gis1.fuquay-varina.org '
  + 'gismapserver.leegov.com cloud.cityofkilgore.com hubcitygis.cityofalbany.net gis.cityofchesapeake.net dsssgis01.summitoh.net gismaps.cityofallen.org maps.laramiecounty.com arcgiscoa.cityofanacortes.org arcgis.tampagov.net gismaps.flower-mound.com '
  + 'gis.auglaizecounty.org maps.medfordmaps.org gis.marinpublic.com gisweb.bozeman.net qcmaps.queencreek.org gis.tpcw.org gisnew.delhitownship.com a2mapscw.a2gov.org a2maps.a2gov.org esri.stoughtonutilities.com gis.putnam-fl.com '
  + 'servergis.brooklynpark.org geoportal.cityoffederalway.com cagisonline.hamilton-co.org arcgisweb.stcloud.org gis.johnsoncitytn.org arcweb1.ycpc.org gisportal.conwaycorp.com maps.deschutes.org maps.las-cruces.org www.joplingis.org gis.cityofmhk.com '
  + 'gis.townofwestspringfield.org arcgis.cityoffoley.org maps.hillsboroughcounty.org gis.peachtree-city.org maps.oxnard.org gisweb.wycokck.org gis.cityofwoodland.org maps.cityofhenderson.com maps.buffalosewer.org coggis.cityofgadsden.com maps.ventura.org '
  + 'mapserver.cityofpalmdale.org gisservices.elpasoco.com maps.steamboatsprings.net maps.silverthorne.org gis.santa-ana.org ccggisprod.columbusga.org maps.garfield-county.com webadaptor.cityoflewiston.org gismaps.glendaleaz.com gis.cityofindustry.org gis.crcog.org '
  + 'gis.arapahoegov.com maps.crgov.com maps.lex-co.com portal.westonfl.org services.deland.org gis.cityofhobart.org maps.arvada.org maps5.vcgov.org gis.cityofshawnee.org gis.cityofdanville.org gis.dupageco.org gismaps.bceo.org '
  + 'maps2.kcmo.org mapd.kcmo.org arcgisserver.cranstonri.org wpbgisportal.wpb.org maps.cityofevanston.org crgis.cedar-rapids.org gis.tpcg.org www.gfgis.com maps.evansvillegis.com arcgis.olatheks.org gis.kalamazoocity.org gis.gocolumbiamo.com gismaps.sheridanwy.net '
  + 'gis.harnett.org maps.lebanontn.org nrhmaps.nrhtx.com lcmaps.lanecounty.org gis.gptx.org maps.mckinneytexas.org maps.planogis.org gis.rockwall.com maps.cityofcarrollton.com gis.westplains.net maps.cityofdenton.com gis.burlesontx.com gis.sumter-sc.com '
  + 'billingsgis.com cw2.townofclaytonnc.org suffolkgis.suffolk-va.net gis.nhcgov.com gis.cityofwhitehouse.com bcgishub.broward.org maps.coj.net gis.lojic.org gis.dallascityhall.com gis.tamarac.org richfieldmngis.com maps.jocogov.org maps.kcwater.info arcgis-app.gjcity.org '
  // Second list, 2026-12-19: each is the agency's own name, and its records lie in that agency's area.
  + 'ags2maps.srcity.org ags3.scgov.net arcgis.mansfieldcity.com arcgis.waxahachie.com arcserver.ghid.org arcserver.madisoncountyky.us bc-gis.bryan-county.org chargisserver.charcityhall.org chgis1.mercergov.org '
  + 'citygis.manitowoc.org cot-maps.org crwwd-gis.crwwd.com crwwd-web.crwwd.com egis.lakewood.org emap.rowlett.com enigma.accgov.com geo.dcwater.com geo.hrsd.com geo.msdbc.org gis.algonquin.org gis.augustawater.org '
  + 'gis.bentonvillear.com gis.biddefordmaine.org gis.dickinsongov.com gis.elizabethtownky.org gis.gainesville.org gis.hardeecounty.net gis.lansdale.org gis.metcom.org gis.miottawa.org gis.mpu.org gis.mpwonline.com '
  + 'gis.msdgc.org gis.newnanutilities.org gis.northamptoncounty.org gis.olws.org gis.palmbayflorida.org gis.revere.org gis.rigov.org gis.salisbury.md gis.sd1.org gis.smcgov.org gis.sncoapps.us gis.vailgov.com '
  + 'gis.washingtoncity.org gis.wauwatosa.net gis.wilsonvillemaps.com gis.windsorgov.com gis2.sheboygancounty.com gis2.solonohio.org gis3.mylongview.com gisdextweb1.hillsboroughcounty.org gismap.mcallen.net '
  + 'gismaps.redwoodcity.org gisportal.indepmo.org gisportal.nud.net gisportal.wmwd.com gisservices.douglasnv.us giswww.westchestergov.com hallgis.hallcounty.org map.pocatello.us mapdata.baytown.org maps.afcity.org '
  + 'maps.boonecountyil.org maps.canton-mi.org maps.cob.org maps.delco-gis.org maps.epwu.org maps.falmouthme.org maps.highlandvillage.org maps.largo.com maps.lexsc.com maps.loganutah.org maps.midwestcityok.org '
  + 'maps.newnanutilities.org maps.nwwsd.org maps.orcity.org maps.semswa.org maps.shawneeok.org maps.sjcpw.us maps.vbartlett.org maps.wbtownship.org maps.wingis.org maps.yakimacounty.us maps1.coj.net mcsefv.medinaco.org '
  + 'montgomeryplans.org ocgis4.ocfl.net parcels.downers.us pascogis.pascocountyfl.net portal.newarkohio.net sws.stcloudcity.com tiogagis.tiogacountypa.us water.cookeville-tn.org www.laytoncity.org www.monroegis.org '
  + 'www.mymanatee.org '
  // Third list, 2026-12-20: turned away before because the address does not say whose it is. Each confirmed by where its
  // records lie: Rhode Island DOT, Clark County flood control (Las Vegas), Western Arkansas GIS, Rockwood Water, Sewer and
  // Gas TN, Olive Branch MS, Boulder County, Derry NH, Twin Falls ID, Jefferson County KS, Muscatine IA, Douglas County NE,
  // and regional councils that keep their member cities' maps (Burlington NC, Piedmont Triad, southern Georgia, east Texas,
  // southeast Missouri, Connecticut metro, Georgetown-Scott County KY, Valdosta GA).
  + 'dotgis.risegis.us breccia.ccrfcd.org portal2.wagis.org geocortex.rwsg.org gis.obms.us amsagsprod1-bouldercounty.msappproxy.net extranet2.derrynh.org tfportal.tfid.org www.jfksgis.us magic-gis.com dcgis.org '
  + 'maps.regisnc.org maps.ptrc.org www.sgrcmaps.com maps.etcog.org maps.semogis.com maps.ctmetro.org gis.gscplanning.com www.valorgis.com apps.alamance-nc.com '
  + 'arcgis.bcnv.org arcgisweb.grovecityohio.gov:6443 gisservices.oakgov.com jccgis.jccal.org map11.incog.org gis.montcopa.org gis.salina.org gis.garrettcounty.org gisinfo.lawrencevillega.org gis.siouxfalls.org suvgis.spanishfork.org eweb.jeffparish.net arcgis.ogdencity.com external-gis.gjcity.org g.naplesgov.com gis.adamscounty.org www.gis.hctx.net www3.rigov.org gisservices.dorchestercounty.net gismaps.nbtexas.org maps.grcity.us arcgis.olatheks.org giswww.westchestergov.com gis.greatfallsmt.net gis.lawrenceks.org gis2.lawrenceks.org arcserver.irwd.com arcserver.rockfalls61071.com gis.georgetown.org honolulugis.org webserverholis.honolulugis.org'
  // 2026-12-22: servers under the agency's own web address.
  + ' gis.whitfieldcountyga.com www.unionco.org gisportal.mountprospect.org gisportal.cityofferndale.org www.1stdistrict.org gis-public.north-slope.org gis.myclearwater.com webgis.hcwd2.org scgis.summitoh.net cityworksuu.talgov.com ags.gisconsortium.org cityworks1.algonquin.org www.mgrcmaps.org gismaps.vbgov.com esri.dunedingov.com docs.cityofelcajon.us maps.adaok.com slcipuapp2.slcgov.com gis.wsscwater.com gisweb.wsscwater.com gis.cityofvancouver.us gis.dogis.org us-gis.normal.org maps.palestinecityweb.org gis.carmichaelwd.org gis.saratogaspringscity.com cityworks.saratogaspringscity.com gis.wpcog.net geodata.cleanwaterservices.org maps.springville.org gis2.stancounty.com tippcitygis.net gis.durangogov.org gis1.hrsd.com gis.ccpa.net hsgis.hollyspringsnc.us atlas.murraycity.org stmgis.stmarysmd.com gispublicweb.provo.org arcgis.cityofls.net gis.lehighcountyauthority.org cw.lehighcountyauthority.org maps.paragould.com maps.grandchute.net gis.mpw.org gis.pittgov.org gis.wjordan.com coigis.indepmo.org gisportal.cctexas.com alleganygis.allconet.org gis.norrycopa.net www.pagis.org external22-gis.gjcity.org gis.postfallsidaho.org webmap.hallcounty.org maps.gocolumbiamo.com maps.bgohio.org gis.bgohio.org alcoa.blountgis.org arcgisiis.office.tomsrivermua.org slco.org cityworks.johnstonnc.com gis.sccmo.org baycitymiportal.org map.wcbwater.org gistoolbox.harnett.org map.exetertownship.com csmgis01.smgov.net gisportal.mcallen.net maps.palmcoastgov.com portal.cityofsparks.us maps.victoriatx.org www3.multco.us maps2.colleyville.com maps.colleyville.com arcgis.valpo.us gis.hkywater.org webmap.suffolk-va.net gis.worthington.org gis.gwinnettcounty.com publicmaps.txkusa.org gis.arlingtonva.us apps.carkw.com gis.polk-county.net maps2.bakersfieldgis.us mawssgis.mawss.com lucity.spmud.com gis.abilenetx.com www5.cityofws.org gis.lafourchegov.org gis.buncombecounty.org gis.bcrawater.com gis.lasan.insidela.org').split(' '));
/** Agencies whose ArcGIS organization hides its name, by the account that owns their public items (2026-12-20). */
const AGENCY_ACCOUNTS: Record<string, string> = {
  AGO_SkagitPUD: 'Skagit Public Utility District, Washington', tragisorg: 'Trinity River Authority of Texas', LosAltosGIS: 'City of Los Altos, California', maringis_admin: 'County of Marin, California',
};
/**
 * Layer names and group headings that must never reach the map, even from an open server: who a utility's critical
 * customers are (hospitals, dialysis centers), customer lists, and the inside of a treatment plant.
 */
export const SENSITIVE = /critical (customers?|needs?|users?|care|meters?|service lines?|accounts?)\b|\b(renal|dialysis|life.?support)\b|customer (data|list|info)|priority customer|treatment plant \/ |school and child ?care/i;
/** Folders an agency marks as not for the public, even where its server answers without a login. */
export const NOT_FOR_PUBLIC = /\/services\/(.*\/)?[^/]*(internal|inter_?office|non_?public|closed_?data|secure|confidential|restricted|consultant|contractor|staff_?only|do_?not)[^/]*\/|\/services\/(.*\/)?[^/]*_employees?\/|\/services\/(private|admin|test|staging|dev|collector)\/|\/(AustinWaterNetwork|SewerTreatmentPlantWebLayerViewer|WWTP_September_2023)\//i;

/** A publisher's trial server: its records may be stale or made up for testing. */
export const TEST_HOST = /^[\w-]*(test|staging|stage|uat|dev|devgis)\d*\.|^test[\w-]*\./i;

/** Private firms, schools and individuals re-post city data: their copies are not the official record. */
const NOT_OFFICIAL = /\b(llc|inc|corp|corporation|ltd|consult(ing|ants?)|engineer(s|ing)|associates|university|college|school|student|esri|demonstration|tutorials?|try ?it|lab|colliers|solutions?|technologies|surveying|architects?|partners|trial|demo|training|sandbox|personal)\b/i;

/** Agencies whose organization names do not say what they are; each was confirmed from its own account and data. */
const KNOWN = /^(geospatialDENVER\b.*|Nashville GIS|MapIT Minneapolis)$/i;
const STATE_NAME = /,\s*(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[DLNA]|K[SY]|LA|M[EDAINSOT]|N[EVHJMYCD]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[TA]|W[AVIY]|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New (Hampshire|Jersey|Mexico|York)|North (Carolina|Dakota)|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South (Carolina|Dakota)|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/;
/** The account's email domain: government, or a city / county / utility's own. */
const GOV_MAIL = /@([\w-]+\.)*(([\w-]+\.)?gov|[a-z]{2}\.us|(cityof|townof|villageof|countyof|ci\.|co\.)[\w.-]+)(_|$)/i;
const GOV_ACCOUNT = /(^|[^a-z])(city|town|village|county|borough|township|parish)[ _-]?(and[ _-]?county[ _-]?)?of[ _-]?[a-z]{3}|[a-z]{3,}[ _-]?(county|township|borough|public[ _-]?works|water[ _-]?(district|dept|authority)|waterdept|utilities|sanitary|sewerdistrict)([ _-]?(gis|[a-z]{2}))?([^a-z]|$)|^(AGOL_Content_OKC|CoSAGIS_Opendata)$/i;
const ACCOUNT_NOT_OFFICIAL = /\.edu|univ|college|student|school|_IU$|consult|engineer|llc|_inc\b|esri|demo|tryit|colliers|hdr|jacobs|aecom|wsp|stantec|kimley/i;

/** "City of Woburn Engineering", "City of College Park": a government named as such, whatever else the name says. */
const GOV_OF = /^(the )?(city|town|village|borough|county|township)( and (county|borough))? of (?!.*\b(llc|inc|corp|schools?|university|consult\w*|demo|test\w*|solutions?)\b)[A-Z]/i;
/** A utility by its own name (Denver Water, Daphne Utilities, Kit Carson Electric): it owns the lines it publishes. */
const UTILITY_NAME = /^(?!.*\b(esri|demo|test\w*|solutions?|university|college|school|research|institute|foundation|council|museum|keeper|headwaters|innovation|consult\w*|engineer\w*|projects?|clean energy|users|uganda|lanka|liberia|ikeja|tata|jos)\b).*\b(water|water (systems?|gis|service|reclamation)|utilities|utilities gis|electric|electric,? gas (&|and) water systems?|gas (&|and) (water|electric)|electric co-?op(erative)?(, inc\.?)?|water,? sewer( (&|and) gas)?|power administration|lighting authority( of [a-z]+)?|sanitation)$/i;

export interface Publisher { host: string; orgName?: string | null; account?: string | null; orgId?: string | null }
/**
 * ArcGIS organizations that hide their name, confirmed by hand from their own items (owner accounts and the agency
 * named in each item's credits), 2026-12-18.
 */
export const AGENCY_ORGS: Record<string, string> = {
  NNPaUnXVoJt8FVVE: 'City of Corvallis, Oregon (account CityOfCorvallis; items credited to the City of Corvallis GIS)',
  Oi9vFzXc8ZcONgM6: 'City of Nome, Alaska (account Nome_GIS; items credited to the City of Nome)',
  KL1aiRJt0tw3BM7h: 'City of Princeton, Texas (city plans, districts and ETJ)',
  hE9igMm8RoNeQRbh: 'City of Smyrna, Georgia (account Smyrna_GA)',
  // 2026-12-20: each publishes a service it names a public view, in its own account, with records in its own area.
  IUhP9plEzDTayUVC: 'City of Zanesville, Ohio',
  F9m2yTRr21g2P6AX: 'Cumming Utilities, Georgia',
  jU4YVDLdY8n9WFKw: 'City of Arcata, California',
  EUsFlZg59mW48NAh: 'Village of Tijeras, New Mexico',
  hV86T7YzQOwBJqd5: 'City of Homer, Alaska',
  IEr9uyRAjD3Fozqy: 'Downers Grove Township, Illinois',
  T28A90X1qY5tyQ6Y: 'Jefferson County, Colorado',
  Px5eQbrWmkruSQbQ: 'Town of Thompson, New York',
  iB3ZHBCWimNx8yOT: 'Silverdale Water District, Washington',
  '5sQwwHAsvUXv8Xfe': 'Monette Utilities, Arkansas',
  whIrgO50Zo8ls2B1: 'Lower Paxton Township Authority, Pennsylvania',
  RiVVnEDEEi8bVsaP: 'Red Rock Rural Water System, Minnesota',
  qnunbWxvlJsj1oVm: 'College Township, Pennsylvania',
  JZ5LHCN4D97kzDpK: 'Washington Township Municipal Authority, Pennsylvania',
  PyQXVJ3wiDmV8alx: 'Englewood Water District, Florida',
  '5YIL0D0DoO2NdL2t': 'Franklin Township Sewerage Authority, New Jersey',
  IRmbH2Cd8d7phPxp: 'City of Conover, North Carolina',
  HLLHUzx8yBgga6a7: 'City of Tulare, California',
  hFdp4RjrJtZQ05QD: 'Town of Dove Creek, Colorado',
  AjzBkj53xt1X32u5: 'Lemont Fire Protection District, Illinois',
  '9Ryy1DsyVOP8MR2j': 'Town of Goffstown, New Hampshire',
  LWxoaLEzJX3150Xk: 'City of Caldwell, Idaho',
  '5khIcA4I6VWVaIie': 'City of Buckhannon, West Virginia',
  Xc1KFl9BeYEpT7c7: 'Duluth North Shore Sanitary District, Minnesota',
  '5oxq0LCboAIVgdgN': 'Town of Weymouth, Massachusetts',
  PG8D0r0xIaxNdVuO: 'Hidden Valley Lake Community Services District, California',
  '9RL0UDVaNxg1PvwI': 'City of Great Falls, Montana',
  VEJ4fCWwtmlbV2HU: 'Hayden Lake Irrigation District, Idaho',
  a0HR33xuh1KoWKl7: 'Mineral County, Montana',
  '6BblYbYmAKnKlWCh': 'Yarmouth Water District, Maine',
  K2lG4DOeDaa3nZkf: 'City of Tupelo, Mississippi',
  ScA2Liqz4XcDow5L: 'Boone County, Iowa',
  FULpfKXdE8WhHh1Y: 'Warwick Sewer Authority, Rhode Island',
  URKkSE6MsjA926qB: 'City of Red Oak, Texas',
  Q162lMMZLeb8KwDU: 'City of Tomball, Texas',
  jpKdciMH2jgINVlm: 'Georgetown Divide Public Utility District, California',
  WSZL7KCp5ZvBFw3M: 'City of Fernley, Nevada',
  RyyV7Z7NMMqumDww: 'South Suburban Sanitary District, Oregon',
  jHc613OISYG2d76b: 'Town of McCandless, Pennsylvania',
  eYH3NsaQKd0zpREV: 'Elizabeth Township, Pennsylvania',
  UNiCFwE9vkk1uXPe: 'Borough of Emsworth, Pennsylvania',
  DyU79jXQ194OJSDo: 'Town of Fairfield, Connecticut',
  iYUISrooqghsj9nd: 'Town of Orange, Massachusetts',
  '9I3laSzg5kOww620': 'City of Waverly, Nebraska',
  s3ZVfsWPHgxFM2HE: 'Town of Wakefield, Massachusetts',
  '8BGCtpzXj7oGtc44': 'City of Magnolia, Texas',
  PdgWN6s7RG2B8bes: 'City of Waupun, Wisconsin',
  wtqvuAomubgNu4Q2: 'City of Lebanon, Missouri',
  '4bmWQuRPclVb1wMz': 'McCandless Township Sanitary Authority, Pennsylvania',
  t0hwnqTVUqkznPcF: 'City of Port Richey, Florida',
  H3hjZHi3Y8GoV1cO: 'Town of Hideout, Utah',
  // 2026-12-20: the login that publishes these services names the agency, and the records lie in its own area.
  BrJrVYDObuVeZdbH: 'City of Mapleton, Utah',
  '1wJDvJrOmH0GVxt1': 'City of Bartow, Florida',
  HRPzojnqx690rKLQ: 'Meridian Township, Michigan',
  g2qMSCNar9dcOtYq: 'City Corporation, Russellville, Arkansas',
  zefgdCfHrcjFIHNk: 'Lake Stevens Sewer District, Washington',
  z8Duli34FfmN3nn5: 'City of Victoria, Texas',
  LGtdbtCuwE7XPoK8: 'Coal Creek Utility District, Washington',
  EHJIZRZ77WzgIElO: 'City of Port Orange, Florida',
  Dd9GPUeSdPGK109w: 'City of Duvall, Washington',
  S9P7ekrLYcX5SF2z: 'City of Alton, Texas',
  '9yzEIJbAp0HzkDjg': 'City of Weslaco, Texas',
  yQnVgFvwEiAtmsAU: 'City of San Juan, Texas',
  hxtt7K3MNs4rxxlr: 'City of Willcox, Arizona',
  Ogm3aSGq7D42VQZE: 'Town of Smithtown, New York',
  pi8Rll0S1Iwgkq8o: 'City of Pendleton, Oregon',
  DAf01WuIltSLujAv: 'City of Portland, Texas',
  CMorYfgNoMMl9pPf: 'Allen County Sanitary Engineer, Ohio',
  ZU4taaeNyNZKxK57: 'Town of Somerville, Tennessee',
  iVgAL45PIFPKIKKT: 'City of Franklin, Wisconsin',
  HqkR3CySve4NGHdL: 'Town of Pecos City, Texas',
  PF9MJiaP5KT319Md: 'City of Turlock, California',
  '955aPCtCNgGL6h93': 'City of Defiance, Ohio',
  cnJiyVVCFyUslPPa: 'Pulaski County, Virginia',
  gP4crPvPyCTHFhOo: 'Atchison County, Kansas',
  bKH10VzEOD8mwk0Y: 'Running Springs Water District, California',
  zIgg9HOZ3VUb7POG: 'City of Rock Falls, Illinois',
  nKIiH0x3pbgsCWiA: 'Elsinore Valley Municipal Water District, California',
  VsJGTl1jmCYBc0EX: 'Asotin County, Washington',
  '39hUH1azcffaIaZy': 'Coral Springs Improvement District, Florida',
  qs5kEhxSKBN0sc7U: 'Reading Area Water Authority, Pennsylvania',
  hSKL9bYjhP4rHxSD: 'Flagler County, Florida',
  il6vO1TutlF580Ku: 'City of Richmond, California',
  SX2VPDGXjzwxnRCU: 'City of Fairbanks, Alaska',
  HNMIfnmUIg26wHJa: 'City of El Campo, Texas',
  tQaXW7Zb1Vphzvgd: 'City of Charleston, South Carolina',
  jRMliNMLfjZe4wXV: 'South Orange County Wastewater Authority, California',
  RCeKzom3YjVSzLle: 'Brownsville Public Utilities Board, Texas (organization BrownsvillePUB, "BPUB Maps and Apps"; its profile states the city charter of 1904)',
  // 2026-12-22: each named by its organization, its account or its staff accounts, with records in its own area.
  ivAMP6vRMPA12GAA: 'City of Monterey Park, California',
  XRrSFvEwSsReIxuA: 'Millcreek City, Utah',
  NLojPQtYgvtbGgW1: 'Utah Division of Drinking Water',
  ZzrwjTRez6FJiOq4: 'Utah Department of Natural Resources',
  '99lidPhWCzftIe9K': 'Utah Automated Geographic Reference Center (AGRC)',
  pA2nEVnB6tquxgOW: 'Utah Department of Transportation',
  '0kxriB5YH89bMHq0': 'Utah Lake Authority',
  dfvAajeAoChwNTWK: 'Big Sandy Area Development District, Kentucky',
  V2n9y2bh8WyGKmfd: 'Pokagon Band of Potawatomi Indians',
  JVljtjYqi1Zsp2Yg: 'Pokagon Band of Potawatomi Indians',
  y0LmN28axL37cW59: 'NC Association of Regional Councils',
  sPh4rev6kHeKOVQn: 'Reno-Sparks Indian Colony',
  z1skQO4KwQpO9kAi: 'Colorado Department of Public Health and Environment (lead service line program)',
  ehV0YC56b0w2eenG: 'Superior Water, Light and Power (ALLETE), Wisconsin',
  rgOADON5HWwafQzd: 'Town of Winter Park, Colorado',
  at3rDjch5X7i9Bag: 'New York City Department of Environmental Protection',
  ZFmKUKfLNHslSqEG: 'South Suburban Parks & Recreation',
  '5npVRhF4UncTFVpN': 'Bethlehem Township Municipal Authority, Pennsylvania',
  cP9VnCIadg6Uilbd: 'New Mexico 911 GIS',
  UwEXjTguDDovBVaQ: 'Western Connecticut Council of Governments',
  YKu9KTHe0ln1JUmf: 'Muscatine Area Geographic Information Consortium',
  xkOPDyh2DVxtFEGe: 'MAP-GIS, Paducah and McCracken County, Kentucky',
  '7iJyYTjCtKsZS1LR': 'MA Executive Office of Energy and Environmental Affairs',
  PaWckjuEwz6CBkgU: 'Auburn, DeKalb, Garrett and Butler GIS, Indiana',
  Lh31gHjN8TojXgnP: 'Southwest Region Planning Commission',
  pQrVKbO4a0hhA72L: 'Town of Jupiter, Florida',
  JUU3wfkYLZ85bP4F: 'City of Milford, Connecticut',
  '7slpyeLQs64QioOs': 'Pioneer Trails Regional Planning Commission, Missouri',
  OwVO8oKCUjTngz5f: 'Southwestern Wisconsin Regional Planning Commission',
  wid5AQd6BHjWWq1h: 'Central Massachusetts Regional Planning Commission',
  '8QEgIgadpceTLwC5': 'New Hampshire Office of Strategic Initiatives',
  h2m1c333osM48uoI: 'New Jersey Sports & Exposition Authority',
  tbnCzQ0iyXeEj5i5: 'Mount Ascutney Regional Commission',
  NbWCmkRTtvyr63CT: 'Lane Geographic Data Consortium (LGDC)',
  s8BzdTejnTIG3ix6: 'City of Greenville, South Carolina',
  Oet4bptlD3nX15vF: 'Bangor Area Comprehensive Transportation System',
  Osi6nedbad6tbPn5: 'East Central Wisconsin Regional Planning Commission',
  McQ0OlIABe29rJJy: 'Oregon Metro',
  Nyy2jc5etPxstAcD: 'Tucker-Northlake Community Improvement District',
  kWAoOMJRyyb8Bfdz: 'Southern New Hampshire Planning Commission',
  djh8oO0rYU7YdX5J: 'Southwest Michigan Planning Commission (SWMPC)',
  BkFxaEFNwHqX3tAw: 'VT Center for Geographic Information',
  '3oKDLimj2hjMeHVw': 'Wyoming Energy Authority',
  T6e33bEB8VeNmfaY: 'Elsa Economic Development Corporation, Texas',
  hEQy6nIL6IiyuNf1: 'New York City Department of Buildings',
  yG5s3afENB5iO9fj: 'City of New York',
  evfpsq4DPUft8Uyf: 'Acadiana Planning Commission',
  nzDDYLS2T557vu92: 'Yurok Tribe AGOL',
  TP25RyVcFNyS7wmH: 'Southeastern Indiana Regional Planning Commission',
  Bno8ta8njjQetbdW: 'R6 Regional Council, Utah',
  DU8Z4qGpxbAXk6wT: 'NYS Geospatial Services',
  HFXT3ZVvUhhNGNnw: 'Western Piedmont COG',
  VkOe3q7u7LGe1XcE: 'Central Shenandoah PDC',
  B3YuzcpeophF9xOv: 'Central Pines Regional Council GIS',
  '19RTQKFnzBtvFuZW': 'Hampton Roads Sanitation District, Virginia',
  JAzvS19rx5b8IqVk: 'Carrabassett Valley Sanitary',
  Z3QKm39v9Qbs2IR5: 'Port of Tacoma',
  HA2thkMWRBDb77XN: 'Southern Georgia Regional Commission',
  Zrr2EH9PR5dJtSjP: 'Ave Maria Utility Company',
  vGc5X57JSFlAK3u5: 'Ute Indian Tribe - GIS',
  ApZoYBVy7eT1Ztnc: 'Cedarview Montwell SSD',
  HepPyrQhgnnNghkp: 'Connecticut Water Company',
  VsJWj43C1HYZ3Hjr: 'Village of Yellow Springs, Ohio',
  '31tN9MNJMaqTXQmi': 'Turtle Mountain Band of Chippewa Indians',
  aWsj5IRJJyfqnzyv: 'Electric Cities of Georgia',
  MUkflNLFq6kzhrRT: 'Buckeye Hills Regional Council',
  fVcw4GvGXZ2a5g3r: 'Regional Intergovernmental Council',
  bVZGKTWko0hqVR5Q: 'City of Concord, New Hampshire',
  rFQQFFw3jz8ox3VY: 'City of Manhattan, Kansas',
  '9Ae9gDD0ADyyTpkP': 'Jurupa Community Services District',
  '90vxQoG8CT8O1MXs': 'LINK-GIS, Northern Kentucky',
  wbOVyMAh2Xdq2fDA: 'Kentucky Water Resource Information System',
  zAR53QQgOYp7LF30: 'Bayou Lafourche Freshwater District',
  VCZSohy9bsHzD6Fq: 'Bennington County Regional Commission, Vermont',
  axT7rnKmGnJkJKDM: 'Village of Antioch, Illinois',
  n7tmgYhGdFVXlI3U: 'Pequannock River Basin Regional Sewerage Authority, New Jersey',
  gopKcZKJvb9XAIZu: 'Arizona Fire & Medical Authority',
  JpP1FSxc7q5Zn98M: 'San Ramon Valley Fire',
  cl7jy9o26BZVwOYD: 'Regional Emergency Dispatch Authority',
  Aip67tTU3LqrNVrO: 'Spokane Valley Fire Department',
  xucUx6LqMhnZxhpk: 'West Pierce Fire & Rescue',
  xLB1QeZdjT9MpHvt: 'South Kitsap Fire and Rescue',
  pFzi7bOdCZMDuqYB: 'Sedona Fire District',
  KbhfSlBy7daRdXFc: 'Downey Fire Department',
  mnt6YBUOP4LNPSCs: 'Peabody Fire Department',
  V5LBi9AV7Us2RBaI: 'Mount Laurel Fire Department',
  oBhmivQFx6McP1s3: 'Central Valley Fire District',
  BXITr19vM0Ee9Q9C: 'Cascade Rural Fire Protection District',
  hbN4GRYlq4aJQFB0: 'Spokane Fire Dist #4',
  ve3rVghL37ib9UBZ: 'Immokalee Fire Control District',
  PIy90TGatzEvlHpA: 'Preston County Office of Emergency Management, West Virginia',
  ufOeQWjwz5JyJXKQ: 'Meade County 911, Kentucky',
  zICgv87cYPyjT0j8: 'Lynn Office of Emergency Management',
  '33Pj3uGvMBs5sk8M': 'Merced Irrigation District',
  hkWlvtqFXqYZu2y5: 'West Kentucky RECC',
  NKDZVnEeZ6ulO4Jv: 'Moorhead Public Service',
  UN4R3TyArTjDlnhb: 'Lower Colorado River Authority',
  aMU4SBD503rQkzzu: 'Cobb EMC',
  a9LGnPEPU5rtxiwv: 'Catoosa Utility District, Georgia',
  '3BU8fwGtyLX3uWmW': 'Haverford Township, Pennsylvania',
  '8mP0YPKpcBKiuXy9': 'Coon Creek Watershed District, Minnesota',
  '3RQJoZkAUQLOEu2Y': 'Western Lake Superior Sanitary District, Minnesota',
  '6AM8yPAeyXiPc9eF': 'Eugene Water & Electric Board, Oregon',
  AVso4yDITKsybTJg: 'City of Fremont, California',
  cYAR0YQ3Tr6M4FbT: 'Sewerage and Water Board of New Orleans',
  egPODqpFb5oWeAEt: 'Union County, North Carolina',
  nm045BuyQhRAuLir: 'Guadalupe County, Texas',
  HsWup310bJE1lcGa: 'City of Orange, California',
  NIOS5f3vobGvnGtD: 'Blount County, Tennessee',
  LU8yNTyyh8FrdvWy: 'County of Ventura, California',
  JJzptGyn7EDStgyp: 'City of Albany, New York',
  q4conq57GX6jE1aJ: 'Coweta County Water and Sewerage Authority, Georgia',
  tollR01vE0RXB77D: 'City of Evansville, Indiana',
  '8K9anHnmjn17FVjr': 'Pleasant View Water and Sanitation District, Colorado',
  wb2dkDj6yTkvZmS4: 'Douglas County, Kansas',
  ddLMx2TX2Kj4K2Wb: 'Delta Diablo Sanitation District, California',
  '71CjTVIqDeXXUUxG': 'Lake County Water Resources Department, California',
  B1yJ6W2oC1kUrC5J: 'Hixson Utility District, Tennessee',
  '0hnEVNXvIdqgRR0s': 'Fulton County, Ohio',
  OPmRdssd8jj0bT5H: 'City of Milpitas, California',
  ZJkBqhk610K1wNez: 'West Branch Regional Authority, Pennsylvania',
  vzUj67q7NblE3GC5: 'City of Eau Claire, Wisconsin',
  ANBLBO8KBjcOreMN: 'City of Eustis, Florida',
  TfZRUlQtRvXDzdvO: 'Cross Valley Water District, Washington',
  '5phvNdCsUqFxfh67': 'Town of Plymouth, Massachusetts',
  '9pvWSjkBMovHQD4c': 'Northampton Township, Pennsylvania',
  p44fQSGBTnSRR4hh: 'City of St. Charles, Missouri',
  msowiG8dzh8lblsY: 'Cedar River Water and Sewer District, Washington',
  '5YJfprDR6T2FT4tY': 'City of Springfield, Oregon',
  '4Dp4hHGSSZ3xU2SR': 'Davidson County, North Carolina',
  InGQckaecgS7hpa8: 'City of San Benito, Texas',
  yoSAzTl66kF8evWN: 'Lancaster Area Sewer Authority, Pennsylvania',
  ozSrAw0Q8SiblUQc: 'Agua Special Utility District, Texas',
  y3aN2XEf58kqhq6M: 'Fallbrook Public Utility District, California',
  dCCOK2qif1vbaQOO: 'Borough of Fair Lawn, New Jersey',
  Ae2apjWUMm5bph7e: 'Wise County, Virginia',
  C7YHeGRObxzp5wWl: 'Irvine Ranch Water District, California',
  Xau5BEIiNiTBGhwO: 'County of Hawaii',
  n1QQsnAVBkeegRxs: 'Lapeer County Road Commission, Michigan',
  COL6rRPkF9w28VGX: 'Walla Walla County, Washington',
  KYBqAJiQGZ6P4wnT: 'Greenwood County, South Carolina',
  wyaWIkxBL9rvTGzh: 'Town of Webster, New York',
  WrpZlkFstpAiOd7z: 'Franklin Township Municipal Sanitary Authority, Pennsylvania',
  eV8mfscEDwBdWYoS: 'Town of Yorktown, New York',
  wN6I8lct5k3LSbyO: 'Town of Flower Mound, Texas',
  W3WmI8CWeKpaagET: 'Craven County, North Carolina',
  LshPANqVGJG22RSY: 'Town of Newington, Connecticut',
  tjTJgu5ZqqixGP2v: 'City of Newnan, Georgia',
  keLQ6SArK9gpAc22: 'Clay County, Florida',
  eQ2vvbCvmxlIgo3a: 'City of Hillsboro, Oregon',
  AGnxSlWCH1COM5Em: 'Frederick Water, Virginia',
  Ptz860OPLeIY55cX: 'Dawson County, Georgia',
  Aelzwo3fQuXDRcoC: 'Avion Water Company, Oregon',
  abcn8A25PPQFVHHF: 'Allegan County, Michigan',
  rZXKAhEda5THzR83: 'Town of Yarmouth, Massachusetts',
  uKbDFv95bcJ3anCC: 'City of Kearney, Nebraska',
  Z3MHTaTojSxUKayj: 'Athens Utilities, Alabama',
  EBpg5ss60qNIqbkq: 'Rapidan Service Authority, Virginia',
  sjEB2e1sbZOsJGl0: 'Sedgwick County Rural Water District, Kansas',
  g8yM34Z7IOCI3L3m: 'Moon Township, Pennsylvania',
  '7PrIZIdGyrMTWQit': 'Lafayette Johnson Saline Water District 2, Missouri',
  pET3krhY1T0smsXf: 'Vance County, North Carolina',
  XE5r0HIjXbZfbxlt: 'Pocono Township, Pennsylvania',
  '3qguAq0PXm64YfPI': 'James Island Public Service District, South Carolina',
  '7HrFOIHjtYIMZyBM': 'Town of Greenfield, Massachusetts',
  nR3ilp9KRhPiX1mb: 'Madison County Sewer and Water District, Ohio',
  '7j9z34UqhFp1gapT': 'Town of Mamaroneck, New York',
  CDkfHb8RioRFb9nh: 'Bella Vista Property Owners Association water utility, Arkansas',
  alxLYecgXwbvnM3O: 'City of Big Spring, Texas',
  zKeJnobNMUux96Vi: 'Central Basin Municipal Water District, California',
  ZPbvuImKiH0xwL8v: 'Costa Mesa Sanitary District, California',
  v9e2oIpFtJe64lth: 'City of Hickory Hills, Illinois',
  hPGyuBCaFm583AVs: 'Essex County, Virginia',
  eY8QuNZ4me3hmQpx: 'Beaver Dam Utilities, Wisconsin',
  CINhdJbuZSZrXNjP: 'Sheboygan Water Utility, Wisconsin',
  x0ITPHrynfCq6GoI: 'Clallam County Public Utility District, Washington',
  iKiXR351dz5u0ZXs: 'Town of Breckenridge, Colorado',
  CPSmaVdVctqO5Kqp: 'City of Jamestown, North Dakota',
  Gbmp5qaBUbr846rq: 'City of Norfolk, Nebraska',
  u0onHMPcMuhh1pux: 'City of Shelbyville, Kentucky',
  wZSvzjji3IxpK7fW: 'City of Mountain House, California',
  cxa1UKw0OoEtY1cZ: 'East Orange County Water District, California',
  JhYrBFDAX9hP1yNx: 'Utilities Board of Tuskegee, Alabama',
  '0EqbxgKQf6JrPr6h': 'City of Vadnais Heights, Minnesota',
  YQLyddqtM8cTAr6Y: 'City of Fountain Inn, South Carolina',
  RLQtED7qlYHuT1ha: 'City of National City, California',
  AiUJ5zllPv5rAKXW: 'City of Grandview Heights, Ohio',
  IycJMguaDexuUduD: 'Lower Swatara Township Municipal Authority, Pennsylvania',
  HbzrdBZjOwNHp70P: 'Montgomery County Planning, Maryland',
  '3Ww0xxsxao12Dntv': 'City of Worthington, Minnesota',
  h0uGuqzrnEChBMVp: 'Sanford Sewerage District, Maine',
  u2GVj9XBeyjTKkMn: 'City of McMinnville, Tennessee',
  z3I4HxFCWafiHSiG: 'City of Edinburg, Texas',
  bKZo2XWGZ9iRhr3T: 'South Granville Water and Sewer Authority, North Carolina',
  YX8fE3ZCbIgUxlFj: 'Village of West Dundee, Illinois',
  '4WBAP9GSBgHPLRdJ': 'City of Chippewa Falls, Wisconsin',
  AtyX8cqqHxBiQIog: 'Town of Southern Pines, North Carolina',
  HrhX0iZc4Ri8HVtK: 'Town of North Reading, Massachusetts',
  DvFgDXTY4DS4ZXFx: 'City of Anna, Texas',
  maIKOLS3Q2B8C4qw: 'Whitpain Township, Pennsylvania',
  QRmTMEqtRjkZ85qX: 'Springdale Water Utilities, Arkansas',
  '234WKrCI77bh5yOY': 'Columbiana County, Ohio',
  w68ystGm4RH8D2Ip: 'Clinton County Road Commission, Michigan',
  dkWT1XL4nglP5MLP: 'Rhode Island Department of Health',
  cSJwzCYLlAugL9vY: 'City of Hallandale Beach, Florida',
  '6QuzuucBh0MLJk7u': 'Onondaga County Water Environment Protection, New York',
  kCfs95nTOYhGGLEz: 'Castro Valley Sanitary District, California',
  uiNhXybiq8wx6AFn: 'City of Orange Township, New Jersey',
  '2n22BYYbrYTYepOT': 'Greene County Sanitary Engineering, Ohio',
  Hy7xW79coh424iD3: 'New Britain Township, Pennsylvania',
  DYDe9RjTeCmIuUMm: 'North Huntingdon Township Municipal Authority, Pennsylvania',
  XMQKAgZWwkgJkYhx: 'Delta Lake Irrigation District, Texas',
  KY9JGTezUL7IvbjY: 'Wellborn Special Utility District, Texas',
  '8FCipc4uuUgyEpbK': 'City of Laredo, Texas',
  uKVv7l4ogd12ByTR: 'Sanitary District of Hammond, Indiana',
  TrCMRSr9CBKziiBY: 'City of Marshall, Michigan',
  nnPdUHKQP39nTRCn: 'City of Bristol, Tennessee',
  LpAdN0lUykfqxx7m: 'City of Monterey, California',
  jTyWTr29CJnXtjGT: 'McKinleyville Community Services District, California',
  ncWSBW7YkPCDIXob: 'South Fork Sewer District, Idaho',
  '9dTWrhPzuDPnUVXr': 'City of Denton, Texas',
  f5akCEJI8E26cilQ: 'City of Vermillion, South Dakota',
  MKJI1IzdI5RxIY6T: 'Village of Fox Lake, Illinois',
  ok04TncNCviO7eie: 'Northern Gila County Sanitary District, Arizona',
  '20jG4lEEwFFdDLse': 'City of Upper Sandusky, Ohio',
  cvN83REvMknnm5oJ: 'City of Whitefish, Montana',
  X6JRTNRk0ApS8Ldv: 'City of Seminole, Oklahoma',
  qwMz1Ra8Qny9RDxC: 'City of Liberty Hill, Texas',
  '6NyQ0otUnCFz960H': 'City of Pryor Creek, Oklahoma',
  XGqWjen7z6J9RQSn: 'North Tahoe Public Utility District, California',
  gcJrJcPpHyVRGU0T: 'Shawano Municipal Utilities, Wisconsin',
  '14QgPA2lJfrU3cPG': 'TriCo Regional Sewer Utility, Indiana',
  GlEnqdgm3eQv6Ys5: 'City of Dania Beach, Florida',
  D0fk94m29uzgDWOi: 'Western Butler County Authority, Pennsylvania',
  '2k8YmKsvDRmtMSmi': 'Donala Water and Sanitation District, Colorado',
  ocMXPQFOaSVZjuSp: 'Village of Pleasant Prairie, Wisconsin',
  TuMyQVg8YRPEnbjv: 'City of Goddard, Kansas',
  S1AluJDScJti1jB6: 'City of Delphos, Ohio',
  XBmqwOHlPh25M7aJ: 'Herriman City, Utah',
  '6rdFM2yuFcLY3Shu': 'Town of Gray, Maine',
  IcBCnHLqYBFCqumt: 'Benchland Water District, Utah',
  '83Q0yPBFDDQ10CBE': 'Pueblo of Isleta, New Mexico',
  '00nPHSQ6nKK70JlN': 'Clearlake Oaks County Water District, California',
  GWtQhrJLt5luTGqX: 'City of Maple Valley, Washington',
  Doo0uCtFqN43C72d: 'City of Perry, Iowa',
  hMpg7vsYb74pEKjX: 'City of Santa Barbara, California',
  vKyMj5kiw2MKx9gd: 'Port of Walla Walla, Washington',
  oHNvOiOAe8DLsuZW: 'City of Clyde Hill, Washington',
  F1XU2NUHViuFpvwS: 'Mount Pleasant Water, Texas',
  wyYd0MFCwlxOmYNq: 'Port of Beaumont, Texas',
  '1SAyrvXTnvKfdFdr': 'City of Coronado, California',
  EDmXP1QjmSmZlvBw: 'Southern Maine Planning and Development Commission',
  j4iUeJBDjMxiPkVg: 'Bennington County Regional Commission, Vermont',
  pHG4ZR8FFSuCMvSA: 'North Central Wisconsin Regional Planning Commission',
  RFIVcRtGL8NgS2zu: 'North Central New Mexico Economic Development District',
  XusgTLrcsuwzsI9l: 'Iowa Great Lakes Sanitary District',
  '0i8WvfNdfTbWrPkh': 'Kalispel Tribe of Indians',
  // Listed under a person's or a consultant's name until 2026-12-23; each serves only its own area's records.
  zuVYcGbo1L9xuj72: 'City of Mountain Home, Idaho',
  rJ3cjDyDh65fslIZ: 'City of Opelika, Alabama',
  '38kxXIgQnOefJPCe': 'City of Emmett, Idaho',
  T8eS7sop5hLmgRRH: 'County of Marin, California',
  ipyDbwUQfysOAPQq: 'Skagit County, Washington',
  S8txlxG0iiDfM8b4: 'University of Central Florida, Utilities and Energy Services',
  // 2026-12-23: accounts that hide their name, each placed by its records and the services beside them.
  hCzFMACCMQgadoak: 'City of Poquoson, Virginia',
  hijIcquGnJsR08JY: 'City of Franklin, Pennsylvania (General Authority)',
  rgOD8zuCAvNTpZCK: 'City of Troy, New York',
  iTSe7lvRheIWGsxW: 'Sanitation District No. 1 of Northern Kentucky',
  Xl0cAd6WMhA7fHTz: 'City of Raymore, Missouri',
  FF9nnOyo3BmLMQuV: 'Uwchlan Township, Pennsylvania',
  HhZPEhljyfplj81m: 'Ohio Township, Pennsylvania',
  C5jGehHIWwh9CwVV: 'Borough of Albion, Pennsylvania',
  wwIvIrgBJFhMOF3W: 'City of Orting, Washington',
};
/** Servers whose layers credit the firm that set them up. */
export const HOST_NAMES: Record<string, string> = { 'cityworksgispro.baltimorecountymd.gov': 'Baltimore County, Maryland', 'gisservices.cityofmesquite.com': 'City of Mesquite, Texas', 'map.pocatello.us': 'City of Pocatello, Idaho', 'gis.clark.wa.gov': 'Clark County, Washington', 'dcgis.org': 'Douglas County, Nebraska', 'gis.co.linn.or.us': 'Linn County, Oregon', 'gis.adamscounty.org': 'Hastings Utilities, Nebraska', 'arcgis.roanokecountyva.gov': 'Roanoke County, Virginia', 'gisweb3.co.wayne.in.us': 'Wayne County, Indiana', 'gis.dublin.ca.gov': 'City of Dublin, California', 'maps.wasatch.utah.gov': 'Wasatch County, Utah', 'lcgis.lakecountyohio.gov': 'Lake County, Ohio', 'maps.bcohio.gov': 'Butler County, Ohio', 'gis.cityofwoodland.org': 'City of Woodland, California', 'maps.littlerock.gov': 'City of Little Rock, Arkansas', 'gis.indy.gov': 'City of Indianapolis and Marion County, Indiana', 'gis.indot.in.gov': 'Indiana Department of Transportation', 'arcgis-web.brazoriacountytx.gov': 'Brazoria County, Texas', 'gis.randolphcountync.gov': 'Randolph County, North Carolina', 'gis.vista.gov': 'City of Vista, California', 'maps.cityofwhitefish.org': 'City of Whitefish, Montana', 'www.mymanatee.org': 'Manatee County, Florida', 'gis.hartford.gov': 'City of Hartford, Connecticut', 'salinas-gis.ci.salinas.ca.us': 'City of Salinas, California', 'portal.henrico.gov': 'Henrico County, Virginia', 'cjaxgisweb.jacksonvillenc.gov': 'City of Jacksonville, North Carolina' };
/**
 * Whether the publisher is shown to be a government body or public utility, and by what. `strong` (web address,
 * organization name or government email) can be approved; an account name alone can only be listed as not reviewed.
 */
/** Public bodies whose ArcGIS organization name the rules below cannot place. Each read and confirmed by hand (2026-12-17). */
// Second list, read 2026-12-19.
const NAMED_AGENCIES = new Set(["west jordan","butte-silver bow","block island water company","port of galveston","bostonmaps","santa fe irrigation district","perkasie regional authority","milwaukie web maps","pembroke pines","massachusetts geodot","vtrans","colleton gis","accessauburn","waseca co.","statesboro gis","lakeway","canton gis online","hendersonville tn","d'iberville gis online mapping","beaverton arcgis online","west sacramento","peters creek sanitary authority","paseo del este mud1","bessemer interactive maps","alexrenew","south windsor connecticut","sunnyslope water company","northstar community services district","little rock water reclamation authority","hartsville public services","greenvilletx","washington-east washington joint authority","the jea, jacksonville fl","sweetwater authority","stamford gis","penn hills dpw","ontariotowngis","okeechobee road and bridge","maptroyny","mawssgis - arcgis online","long creek water dept","londonderry maps online","crystal clear sud","cranston ri gis","cloudcroftnm","wsdot online map center","nmdot arcgis online","new lisbon","harrah","sparta wisconsin","your grandview","stonecrest ga","soddy-daisy","southeast metro stormwater authority","sd1","mountain brook","miami beach gis","metro water recovery","marana, arizona","map pleasant hill","vancouver online maps","glendale town corporation","park city municipal corp.","ashley valley water and sewer","community water company of green valley","delta city corporation","greenville water arcgis online","capitol region watershed district","h2o america","kentucky transportation cabinet","pa_lancastertwp","papio-missouri river nrd","military installation development authority","utah inland port authority","cftod agol","klamath irrigation district","harlingen irrigation district","elephant butte irrigation district",
  "njdep bureau of gis","michigan dept. of environment, great lakes, and energy","kygovmaps","south florida water management district","nc dept. of environmental quality","georgia association of regional commissions","rancho cucamonga enterprise gis","arcgis online for maryland","oregon arcgis online","gables gis","braintree gis","oklahoma water resources board","chula vista gis","overland park gis online portal","azgeo arcgis online (ago)","nj highlands council","west tn planning","cottage grove gis","archdale planning","moa watershed management services online mapping","wisconsin dept of transportation","tulalip tribes","golden triangle planning and development district, inc.","dept. of commerce, community, & economic development","cdot arcgis online","maricopa association of governments","mile high flood district","surprise arcgis online","lincoln co tn gis","henderson ky gis","east baton rouge gis map portal","kirkland cityhub online","ohio valley regional development commission","agol for snoqualmie indian tribe","massgis - bureau of geographic information","big bear lake gis","land of sky regional council","vermont agency of natural resources","raymoregis","the woodlands gis","hawaiʻi statewide gis program","vt association of planning and development agencies hub community","vt association of planning and development agencies","northern virginia regional commission","coachella valley association of governments","community planning association of southwest idaho","regis an agency of the grand valley metro council","san diego association of governments","norristown","puyallup tribe of indians","cape coral gis","clackamas river water providers","mountainland association of governments","lcog gis online","south portland gis","davenport iowa gis maps","greene county engineers office","langford water association","belmont gis mapping online","auburn gis web services","new river valley regional gis resource","phelan pinon hills community services district","southwestern pennsylvania commission","sharegis ny","rockingham planning commission","waterbury vt","morristown hamblen gis","ohio environmental protection agency","rice creek watershed district","pioneer valley planning commission","central water association","pulaski area gis","caltrans district 11 gis","south central planning & development commission","guadalupe-blanco river authority","madison-rexburg gis","nh statewide asset data exchange system (sades)","cape cod commission","dripping springs water supply corporation","government of guam gisweb portal","northern colorado water association","american samoa government","new mexico environment department","cmpdd gis geoportal","western area water supply","washington county engineering and development services","middle peninsula planning district commission","idaho transportation department","nhdes arcgis online","southside planning district commission","minnesota pollution control agency","cleveland | gis"]);

/** Accounts whose name reads like a utility's and is not: Esri's own demonstration data, and an engineering firm's project files. */
const NOT_AN_AGENCY: Record<string, string> = { WhFnd51GeOZfyk7U: 'Esri’s demonstration account “ArcGIS for Water Utilities”', xZdfMqVvwh2IXFYz: 'an engineering firm (SGM Inc.)' };
export function officialPublisher(p: Publisher): { official: boolean; strong: boolean; by: string } {
  const yes = (by: string, strong = true) => ({ official: true, strong, by });
  if (p.orgId && Object.hasOwn(NOT_AN_AGENCY, p.orgId)) return { official: false, strong: false, by: NOT_AN_AGENCY[p.orgId] };
  if (p.orgId && AGENCY_ORGS[p.orgId]) return yes(AGENCY_ORGS[p.orgId]);
  if (AGENCY_HOSTS.has(p.host.toLowerCase())) return yes(`the agency’s own map server (${p.host})`);
  if (GOV_HOST.test(p.host) || (OWN_NAME_HOST.test(p.host) && !TEST_HOST.test(p.host))) return yes(`government web address (${p.host})`);
  if (p.orgId && PLACE_ORGS[p.orgId]) return yes(`an account named for the place its records lie in (${PLACE_ORGS[p.orgId]})`, false);
  const org = (p.orgName ?? '').trim(), account = (p.account ?? '').trim();
  if (Object.hasOwn(AGENCY_ACCOUNTS, account)) return yes(`the agency’s own account (${AGENCY_ACCOUNTS[account]})`);
  if (NAMED_AGENCIES.has(org.toLowerCase().replace(/\s+/g, ' '))) return yes(`ArcGIS organization “${org}”, a public body`);
  if (org && GOV_OF.test(org)) return yes(`ArcGIS organization “${org}”`);
  if (org && UTILITY_NAME.test(org)) return yes(`the utility itself, “${org}”`);
  if (org && NOT_OFFICIAL.test(org)) return { official: false, strong: false, by: `organization “${org}” is not a public agency` };
  if (org && (GOV_NAME.test(org) || STATE_NAME.test(org) || KNOWN.test(org))) return yes(`ArcGIS organization “${org}”`);
  if (account && !ACCOUNT_NOT_OFFICIAL.test(account)) {
    if (GOV_MAIL.test(account)) return yes('account with a government email address');
    if (GOV_ACCOUNT.test(account)) return yes(`account name “${account}”`, false);
  }
  return { official: false, strong: false, by: org ? `organization “${org}” is not shown to be a public agency` : 'the publisher is not identified' };
}

const RESTRICTED = /(non-?commercial|not (be )?(used )?for (any )?commercial|commercial (use|purposes?|resale)[^.]{0,40}(prohibited|not (allowed|permitted|authorized)|forbidden)|no commercial use|(may|shall|must|can) ?not be (re-?distributed|re-?produced|copied|shared|published|disseminated|transmitted|transferred|sold)|(prior|express|written)( written)? (consent|permission|approval|authorization)|(internal|official|staff|employee|city|county) use only|not (intended )?for public (use|release|distribution)|confidential|(is|are) (strictly )?prohibited|\bCC[- ]BY[- ]NC|-ND\b|licen[cs]e agreement (is )?required|security sensitive|critical infrastructure information)/i;
/** Ractify is a paid product: terms that keep others from selling or profiting from the data need an agreement first. */
export const NO_RESALE = /(no ?one|not|never|prohibit\w*|forbid\w*|without)[^.]{0,80}\b(re-?s(ell|old|ale)|sell|sold|for (a )?profit|make a profit|commercial gain|profit from)\b|\b(re-?s(ell|old|ale)|sell|sale)\b[^.]{0,60}(prohibited|forbidden|not (be )?(allowed|permitted))/i;
/** Text that tells users how the data may be used: an open license, or an "as is / general reference" notice. */
const USE_TERMS = /(creative commons|\bCC[- ]?(BY|0)\b|public domain|open (data|database|government) licen[cs]e|\bODbL\b|\bPDDL\b|no (restrictions|access and use|use limitations?)|as[- ]is|general (reference|information)|reference (only|purposes?)|informational? (use|purposes?)|planning purposes|no warrant(y|ies)|without (any )?warrant(y|ies)|not (warrant|guarantee)|makes no (warrant|claim|representation|guarantee)|disclaim|not (a )?(legal|survey|substitute)|free(ly)? (to use|available)|user assumes|at (your|their|the user.?s) own risk|not (be )?(held )?(liable|responsible))/i;

/**
 * The publisher keeps the layer for itself or a few named readers, and says so in its notes: staff, one department or one
 * application only, not to be shared or shown to the public, passed on only by permission. Such a layer is left out even
 * when anyone can open it. Not meant: a warranty notice that says what the data was made for ("developed for its internal
 * purposes only, not designed for general use by the public"), which cities put on their open data too.
 */
export const KEPT_INSIDE = new RegExp([
  // "For City of Fargo Use Only", "GHID use only", "for its internal purposes only", "created exclusively for the internal use of the City".
  /\bfor (?!use\b)(?:(?!\b(?:reference|planning|information(?:al)?|general|illustrative|educational|display|public)\b)[^.;:]){2,60} use only\b|^\s*[A-Z]{2,8} use only\b|\binternal (city |town |county |staff )?(use|purposes?) only\b(?!,? and (is|are|was|were) not (designed|intended))|\b(only|solely|exclusively) for (the |its )?internal\b/,
  /not (to )?be (publicly )?(re-?)?(shared|distributed|disseminated|released|published|transferred|provided or assigned|assigned)\b|\bdo not (publish|share|(re-?)?distribute|disseminate|release|transfer)\b|\b(shall|may|must|will) not (re-?)?(distribute|disseminate|transfer)\b|\bnot to be (copied|reproduced)\b/,
  /\bnot (available |intended |meant |designed )?for (general |the )?(public|open) (use|dissemination|view(ing)?|access|consumption|distribution|release)|\bnot authorized for use outside\b|^\s*restricted\s*(\.|$)/,
  /\b(for|by) [^.;]{0,70}\b(staff|employees|personnel|crews|contractors|department|division) only\b|\bfor (the )?use (by|of) [^.;]{0,60}\b(staff|employees|personnel)\b(?![^.;]{0,40}\b(public|residents|visitors|customers|citizens))/,
  /\b(only|solely|exclusively) (be )?used by\b|\bused (only|solely|exclusively) by\b|\bonly authorized (users|personnel|staff)|\bauthorized (partners|contractors)\b|\bapplication only\b|\bstaff (web ?)?(sites?|viewers?|maps?|app(lication)?s?|to edit)\b/,
  /\bfor ([\w’']+ ){0,3}?(internal|in-?house)( \w+)? (use|viewers?|viewing|views?|application|mapping application)s?\b(?! (by|of|and|or) )|\b(internal|in-?house) (city |county |town |staff )?use( only)?\s*([.;]|$)|\binternal (web )?view(er|s)\b|['’]s internal [\w ]{0,24}application/,
  /distribution[^.]{0,50}\b(requires?|without)\b[^.]{0,30}(permission|approval|consent)|\bfor internal or personal use\b|data sharing agreement|\bbioterrorism act\b/,
  /\baccess (is |are )?(restricted|limited) to\b|public access[^.]{0,50}\brestricted\b|\buse is (hereby |thereby )?restricted\b|\bsharing: ?organi[sz]ation\b/,
].map((r) => r.source).join('|'), 'i');

export type TermsState = 'allowed' | 'not_stated' | 'restricted';
export function termsOf(...texts: (string | null | undefined)[]): { state: TermsState; quote?: string } {
  const t = texts.filter(Boolean).join(' . ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim();
  const bad = REUSE_FORBIDDEN.exec(t) ?? RESTRICTED.exec(t) ?? NO_RESALE.exec(t) ?? KEPT_INSIDE.exec(t);
  if (bad) return { state: 'restricted', quote: bad[0].slice(0, 160) };
  const ok = USE_TERMS.exec(t);
  return ok ? { state: 'allowed', quote: t.slice(0, 240) } : { state: 'not_stated' };
}

/** Trial, withdrawn or derived copies: never listed. */
export const STALE_COPY = /\b(old|backup|bak|supersed\w*|deprecated|do not use|temp|tmp|draft|test\w*|select(ion|ed)|dissolve[d]?)\b|_(old|bak|test|temp|tmp)\b/i;
/** A snapshot of the publisher's own records, named by its date or as a copy. Real records of a known age: listed only
 * where nothing current covers the same ground (scripts/build-us-catalog.mts), never in place of a live layer. */
export const DATED_COPY = /\b(archive[ds]?|copy|export(ed)?|clip(ped)?|joined?|merge[d]?|(19|20)\d\d)\b|_(copy|export|clip|\d{6,8})\b/i;

/** Open water and surface drainage: real assets, but not buried pipes, so they are never drawn as a main. */
export const NOT_A_PIPE = /\b(channel|ditch(?:es)?|swale|stream|creek|river|canal|bayou|flow ?(line|path|direction)|drainage (line|path|way)|centerline|virtual|connector|casing|right.of.way|route|trail|kayak|canoe|tour|paving|street|road)s?\b/i;

export function decide(p: { publisher: Publisher; terms: TermsState; title: string; service: string; hasAssetFields: boolean; records: number | null; noun?: string }): { review: 'approved' | 'pending' | null; reason: string; dated?: boolean } {
  if (p.terms === 'restricted') return { review: null, reason: 'terms forbid or limit use' };
  const o = officialPublisher(p.publisher);
  if (!o.official) return { review: null, reason: 'publisher not shown to be official' };
  // Service line inventories are republished under dated names ("ServiceLine_Update_112525") and stay the current
  // inventory: for them only the date suffix is not read as a snapshot; every other mark of a copy still is.
  const inventory = /service[ _-]?lines?|lcrr|lsli?\b/i.test(`${p.title} ${p.service}`);
  const undated = (s: string) => (inventory ? s.replace(/_\d{6,8}\b/g, '') : s);
  if (STALE_COPY.test(undated(p.title)) || STALE_COPY.test(undated(p.service))) return { review: null, reason: 'old, test or derived copy' };
  // "Bear Creek Fire Hydrant", "Main Street Sewer": the place in front of an asset is not the asset.
  const named = p.title.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/street ?(light|inlet)/gi, '$1').replace(/\b(creek|river|canal|bayou|street|road|stream)s?\b(?=.*\b(hydrants?|manholes?|mains?|pipes?|valves?|inlets?|sewers?|catch ?basins?|culverts?|water ?lines?)\b)/gi, ' ');
  if (p.noun !== OPEN_DRAIN && NOT_A_PIPE.test(named)) return { review: null, reason: 'open channel or drawing aid, not a utility pipe' };
  if (!p.records) return { review: null, reason: 'no record count' };
  if (DATED_COPY.test(undated(p.title)) || DATED_COPY.test(undated(p.service))) return { review: 'pending', reason: 'dated copy: fills a gap only', dated: true };
  if (!o.strong) return { review: 'pending', reason: 'publisher known by account name only' };
  if (p.terms === 'not_stated') return { review: 'pending', reason: 'terms not stated' };
  if (!p.hasAssetFields) return { review: 'pending', reason: 'no asset fields' };
  return { review: 'approved', reason: o.by };
}

const words = (s: string) => ` ${s.replace(SAN_PLACE, 'saint').replace(/storm/gi, (x) => (/^S/.test(x) ? 'Storm' : 'storm')).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[^A-Za-z0-9]+/g, ' ').toLowerCase()} `
  // "Sewerlines", "WATERMAIN", "stmmain": names written as one word say the same thing.
  .replace(/ (water|sewer|storm|stm|san|gas|fiber|force|gravity)(drains?|lines?|mains?|pipes?|valves?|meters?|man ?holes?|laterals?|hydrants?|inlets?|clean ?outs?)(?= )/g, ' $1 $2')
  // Esri's utility template writes the network as one letter: wMain, wPressurizedMain, wLateralLine.
  // "Water_Main_SD" is San Diego's water mains, not a storm drain.
  .replace(/ (water (?:mains?|lines?|valves?|hydrants?)|sewer (?:mains?|man ?holes?|laterals?)) sd /g, ' $1 ')
  .replace(/ s ?mh(?=s? )/g, ' sewer manhole').replace(/ st ?m(?:h|an ?holes?)(?=s? )/g, ' storm manhole').replace(/ ms4(?=[a-z])/g, ' ms4 ')
  // "SWR" is sewer, except in front of water: Butler County's Southwest Regional Water District. A lone "S" proves nothing
  // for a manhole: Lower Providence's "LP_S_Manholes" stand on its storm pipes, Eden's "S_manholes" on its sewers.
  .replace(/ swr (?!water)/g, ' sewer ').replace(/ s (?=(gravity|force|lift ?stations?) )/g, ' sewer ').replace(/ rec w /g, ' reclaimed water ')
  .replace(/ w (?=(mains?|pressur\w*|laterals?|service|distribution|transmission|gravity|(system |control )?valves?|hydrants?|pump(ing)? ?stations?) )/g, ' water ');
/** Work logs and events recorded at a place, not the asset itself. */
const WORK_LOG = / (clean(?! ?outs? )\w*|repairs?|repaired|inspect\w*|history|historical|flush\w*|smoke|cctv|rehab\w*|work ?orders?|incidents?|maint\w*|collected|sampl\w*|testing|monitor\w*|violations?|blockages?|overflows?|sso|locates?|markers?|replace\w*|priority|condition|assessment|status|needs?|missing|edits?|notes?|lined|lining|opportunit\w*|pollution|spills?|photos?|painting|part(y|ies)|out of service|inactive|retired|removed) /;
/** Service names that mean everything inside is out of use. */
const OUT_OF_USE = / (history|historical|inactive|retired|removed) /;
/** Drawing aids, surface features and filtered subsets of a network that is listed in full. */
const NOT_ASSET = / (lidar|mapillary|dump|ditch(es)?|barriers?|contours?|topo\w*|plss|parcels?|streams?|hydrolog\w*|hydro ?\d*|surface|paths?|areas?|basins? (area|line)|watersheds?|elevation|arrows?|direction|open ?channels?|water ?courses?|open drain(s|age)?|root control|gutters?|streets?|jetting|televis\w*|permeable|pavement|pavers?|no new|presumed|restrictions?|extensions?|proposed|planned|future|possible|potential|impacts?|subway|transit|rail\w*|bridge ?lines?|water flow|bus|projects?|ponds?|basin boundar\w*|outfall areas?|rain gardens?|bio ?retention|swales?) /;
const SEWER = / (ss|san|sanitary|sewer|sewers|wastewater|waste water|ww|sanmain|sswr) /, STORM = / (ms ?4|storm|stormwater|stormsewer|sd|sw|stm|strm|strom|drain|drains|drainage|culverts?|inlets?|catch ?basins?|cb) /, WATER = / (water|potable|hydrants?|wtr|watermain|reclaim(ed)?|reuse) /;

const ELECTRIC = / (electric\w*|elec|power ?lines?|\w*power lines?|energized|kv) /, GAS = / (gas|natural gas) /;
/** Phone and cable companies' networks re-posted in an agency's account, and maps of where service is sold. */
const CARRIER = / (rcn|sparklight|cable one|pic|nstar|eversource|mcnc|conterra|fiber ?light|gcec\w*|everstream|astound|consolidated|metronet|ting|hotwire|unite private|zayo|lumen|centurylink|level 3|at t|att|comcast|xfinity|verizon|crown castle|segra|spectrum|charter|frontier|windstream|cox|google|uniti|lightpath|altice|t mobile|sprint|mci|available|availability|coverage|served|unserved|passings?|providers?|bead) /;
const FIBER = / (fiber|fibre|fiberoptic|telecom\w*|communications?) /;
function refineOther(t: string, s: string, geometry: 'line' | 'point', layer: string): { layer: string; noun: string } | null | undefined {
  if (/ (banners?|design files?|directional|don t use|do not use|not an asset|template|signs?|(traffic|signal|detector) loops?|load forecast) /.test(t) || / (load forecast|duplicates?|inactive|abandoned) /.test(s)) return null;
  if (/ traffic poles? /.test(t)) return null;
  if (CARRIER.test(t) && (layer === 'telecom' || / conduits? /.test(t))) return null;
  if (/ conductors? /.test(t) && !FIBER.test(t) && geometry === 'line') return / abandoned /.test(t) ? null : { layer: 'electric', noun: / (ug|underground) /.test(t) ? 'Underground electric line' : / (oh|overhead) /.test(t) ? 'Overhead electric line' : 'Electric line' };
  if (FIBER.test(t) && geometry === 'point' && / poles? /.test(t)) return { layer: 'pole', noun: 'Utility pole' };
  if (FIBER.test(t) || (layer === 'telecom' && FIBER.test(s))) {
    if (CARRIER.test(t) || CARRIER.test(s)) return null;
    if (geometry === 'line') return / (conduits?|ducts?|innerducts?) /.test(t) ? { layer: 'telecom', noun: 'Telecom conduit' } : { layer: 'telecom', noun: FIBER.test(t) || / fib/.test(s) ? 'Fiber route' : 'Telecom line' };
    if (/ man ?holes? /.test(t)) return { layer: 'telecom', noun: 'Telecom manhole' };
    return osp(FIBER.test(t) ? t : `${t} fiber`);
  }
  if (layer === 'electric' && (/ (pipelines?|canals?|structures?) /.test(t) || (/ (canals?|fiber) /.test(s) && !ELECTRIC.test(t)))) return null;
  if (geometry === 'point') {
    if (/ (street ?lights?|streetlights?|light ?poles?|luminaires?) /.test(t)) return { layer: 'pole', noun: 'Street light' };
    if (/ (utility|power|electric) ?poles? /.test(t) || (/ poles? /.test(t) && ELECTRIC.test(s))) return { layer: 'pole', noun: 'Utility pole' };
    if (/ (transformers?|switch ?gears?) /.test(t)) return { layer: 'electric', noun: / switch/.test(t) ? 'Electric switchgear' : 'Electric transformer' };
    const asset = osp(t) ?? (/ (vaults?|cabinets?|pedestals?|splices?|hand ?holes?|pull ?box(es)?) /.test(t) && !WATER.test(s) && !SEWER.test(s) && !STORM.test(s) ? osp(`${t} ${s}`) : null); if (asset) return asset;
    if (/ valves? /.test(t) && (GAS.test(t) || (GAS.test(s) && !WATER.test(t)))) return { layer: 'gas', noun: 'Gas valve' };
    return undefined;
  }
  if (/ duct ?banks? /.test(t)) return FIBER.test(t) || FIBER.test(s) || layer === 'telecom' ? { layer: 'telecom', noun: 'Telecom duct bank' } : ELECTRIC.test(t) || ELECTRIC.test(s) || layer === 'electric' ? { layer: 'electric', noun: 'Electric duct bank (underground)' } : { layer: 'utility', noun: 'Duct bank (use not stated)' };
  // A conduit its own name does not explain is what its service is about.
  if ((layer === 'utility' || layer === 'electric') && / conduits? /.test(t) && !SEWER.test(t) && !STORM.test(t) && !WATER.test(t) && !ELECTRIC.test(t)) return STORM.test(s) && !SEWER.test(s) ? { layer: 'storm', noun: 'Storm sewer' } : SEWER.test(s) && !STORM.test(s) ? { layer: 'sewer', noun: 'Sewer main' } : ELECTRIC.test(s) || / (signals?|traffic|lighting|street ?lights?) /.test(`${s}${t}`) ? { layer: 'electric', noun: 'Electric conduit' } : { layer: 'utility', noun: 'Conduit (use not stated)' };
  if (SEWER.test(t) || STORM.test(t) || WATER.test(t)) return / chilled water /.test(t) ? { layer: 'utility', noun: 'Chilled water line' } : undefined;
  if (/ steam /.test(t) && / (mains?|lines?|pipes?|distribution|tunnels?) /.test(t)) return { layer: 'utility', noun: 'Steam line' };
  const run = / (mains?|lines?|pipes?|pipelines?|conductors?|primary|secondary|services?|distribution|transmission|circuits?|feeders?|cables?|spans?|conduits?|duct ?banks?|under ?ground|overhead|ug|oh) /;
  // "Transmission" alone can be a water main: without the word electric, only a power company's own terms count.
  if (ELECTRIC.test(t) || (layer === 'electric' && / (conductors?|primar(y|ies) (lines?|conductors?|oh|ug|overhead|under ?ground|cables?)|primaries|secondary (lines?|conductors?)) /.test(t) && !WATER.test(s)) || (ELECTRIC.test(s) && !GAS.test(t) && run.test(t))) {
    if (!run.test(t) || / (service (area|territor\w*)|vehicles?|charg\w*|fences?|meters?) /.test(t)) return null;
    // Overhead and underground are kept apart: only lines stated to be underground are drawn below the ground in 3D.
    return { layer: 'electric', noun: / (under ?ground|ug|buried|conduits?|duct ?banks?) /.test(t) ? 'Underground electric line' : / (overhead|oh|aerial) /.test(t) ? 'Overhead electric line' : 'Electric line' };
  }
  if (GAS.test(t) || (GAS.test(s) && run.test(t))) {
    if (!run.test(t) || / (wells?|stations?|leases?|fields?|oil) /.test(t)) return null;
    return { layer: 'gas', noun: / services? /.test(t) && !/ mains? /.test(t) ? 'Gas service line' : 'Gas main' };
  }
  if (layer === 'electric' || layer === 'gas') return / (mains?|lines?|pipes?|transmission) /.test(t) && WATER.test(s) && !SEWER.test(s) && !STORM.test(s) ? { layer: 'water', noun: 'Water main' } : null;
  return undefined;
}

/**
 * Corrects or drops a layer whose name contradicts the automatic class. The layer's own name decides first and its
 * service name second; a layer neither of them explains is dropped rather than guessed.
 */
/**
 * Layers whose name says nothing about the network, placed by their publisher's own data and checked by hand. Each
 * line says what proves it.
 */
export const CONFIRMED: Record<string, { layer: string; noun: string; why: string }> = {
  // The town's "Stormwater Pipes" (2,383 records) went private; this public copy has the same 2,383 records.
  'https://services3.arcgis.com/Ln79nASXXta396ZQ/arcgis/rest/services/NorthWilkesboro_TownWebMap/FeatureServer/9': { layer: 'storm', noun: 'Storm sewer', why: 'same records as the town\'s Stormwater Pipes' },
  // Outfall inspections: receiving stream, turbidity, floatables.
  'https://services3.arcgis.com/Ln79nASXXta396ZQ/arcgis/rest/services/NorthWilkesboro_TownWebMap/FeatureServer/8': { layer: 'storm', noun: 'Storm outfall', why: 'fields name the receiving stream' },
  // Called only "Outfalls"; each of the 17,083 records is a pipe, box culvert or flume with its material. The city's inlets and storm sewers are listed from the same account.
  'https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services/Outfalls/FeatureServer/0': { layer: 'storm', noun: 'Storm outfall', why: 'fields give the type of drain and its material' },
  // "Overflow" reads as an incident log; each of the 789 records is a permitted outfall, not a spill.
  'https://services6.arcgis.com/DZHaqZm9cxOD4CWM/arcgis/rest/services/Combined_Sewer_Overflow__CSO__Outfalls/FeatureServer/20': { layer: 'sewer', noun: 'Sewer outfall', why: 'fields give the permit and outfall number and the river it empties into' },
  // Mapleton, Utah gave its hydrant layer a new number and the name "Water_Fire_Hydrants_Flushing": the same 1,189 hydrants, not a flushing schedule.
  'https://services1.arcgis.com/BrJrVYDObuVeZdbH/arcgis/rest/services/Water_Fire_Hydrants_2/FeatureServer/0': { layer: 'water', noun: 'Fire hydrant', why: 'fields give the size, maker and address of each hydrant' },
  // Salt Lake City withdrew "Hydrants_2020". This year's public list is called only "outputLayer": 6,893 rows for 6,823 hydrant numbers, so one row per hydrant.
  'https://services.arcgis.com/mMBpeYj0vPFotzbe/arcgis/rest/services/Hydrants_2026_for_Dashboard_View/FeatureServer/0': { layer: 'water', noun: 'Fire hydrant', why: 'fields give the hydrant number, size, main size and maker' },
};
export function refineClass(l: { title: string; service: string; layer: string; noun: string; geometry: 'line' | 'point'; url?: string }): { layer: string; noun: string } | null {
  const sure = l.url ? CONFIRMED[l.url] : undefined;
  if (sure) return { layer: sure.layer, noun: sure.noun };
  if (english(l.title) !== l.title) l = { ...l, title: english(l.title) };
  const septic = septicNoun(l.title, l.service, l.geometry); if (septic) return { layer: 'sewer', noun: septic };
  // Out of the ground, not in it yet, or a trial table: never drawn as a line in service.
  if (/ (abandon\w*|removed|under construction|delete|demo|copy ?two) /.test(`${words(l.title)}${words(l.service)}`) || /^ ?(construction|rented) /.test(words(l.title)) || / test $|hydrant ?test /.test(words(l.title))) return null;
  // Farm field tiles, sales prospects, and "waterlines" on a map of creeks.
  if (/ (tile investigations?|potential commercial) /.test(`${words(l.title)}${words(l.service)}`) || (/ creeks? /.test(words(l.service)) && / water ?lines? /.test(words(l.title)))) return null;
  // "SW" is secondary (irrigation) water in Utah's towns, not stormwater.
  if (/ secondary water /.test(`${words(l.title)}${words(l.service)}`) && / (sw|pi) /.test(words(l.title))) return null;
  if (l.geometry === 'line' && openDrain(l.title, l.service)) return { layer: 'storm', noun: OPEN_DRAIN };
  // Lead and copper service line inventories name the rule, not the water ("LSLI", "LCRR Statusv2"): the class found
  // from the rule's columns stands, except for work logs, replacement lists, sampling, surveys and time sliders.
  if (l.noun === 'Water service line (inventory record)') {
    const both = `${l.title} ${l.service}`.replace(/_/g, ' ');
    return /service ?lines?|service connections?|laterals?|lcrr|lsli?\b|lead/i.test(both) && !/work|replace|request|sampl|survey|time ?slider|outreach|notif|letter/i.test(both) ? { layer: 'water', noun: l.noun } : null;
  }
  const t = words(l.title), s = words(l.service);
  const kinds = (x: string) => [STORM.test(x) && 'storm', SEWER.test(x) && 'sewer', WATER.test(x.replace(/ (storm|waste) water(?= )/g, ' ')) && !/ (ground|surface|rain) water /.test(x) && 'water'].filter(Boolean) as string[];
  // Inside a maintenance or inspection service, only layers named as the asset itself count ("Storm Manholes").
  const asset = kinds(t).length === 1 && / (mains?|lines?|pipes?|man ?holes?|inlets?|catch ?basins?|hydrants?|valves?|clean ?outs?|laterals?) /.test(t);
  if (WORK_LOG.test(t) || OUT_OF_USE.test(s) || (WORK_LOG.test(s) && !asset) || / (lidar|contours?|topo) /.test(s) || NOT_ASSET.test(t.replace(/ street ?lights? /, ' light '))) return null;
  // Electric, gas, steam and lighting: the layer's own name must say so ("Primary Underground" inside an electric map also counts).
  if (l.geometry === 'line' && / gathering (pipe)?lines? /.test(t) && GAS.test(`${t}${s}`)) return / oil /.test(t) ? { layer: 'pipeline', noun: 'Oil and gas gathering line' } : { layer: 'gas', noun: 'Gas gathering line' };
  const other = refineOther(t, s, l.geometry, l.layer); if (other !== undefined) return other;
  if (/ culverts? /.test(t) && !/ non culvert /.test(t)) return / (headwalls?|end ?walls?|markers?|signs?|crossings? inventory) /.test(t) ? null : { layer: 'storm', noun: 'Culvert' };
  const kind = (x: string) => (STORM.test(x) ? 'storm' : SEWER.test(x) ? 'sewer' : WATER.test(x) && !/ (ground|surface|rain) water /.test(x) ? 'water' : null);
  // The nearest heading that speaks of one network decides before the service title, which often names them all.
  // "CB" in a heading is as often a town (Cocoa Beach) as a catch basin.
  const near = headings(l.service).map((h) => kinds(words(h).replace(/ cb (?=.* (lift|sewer|water|sanitary) )/, ' '))).find((k) => k.length === 1)?.[0] ?? null;
  // In a map of water and sewers, valves and distribution or transmission mains are the water system's (read from 27 such layers, 2026-12-22).
  // Force mains, vacuum and STEP systems and gravity lines are the sewer's, also beside reclaimed water.
  const both = kinds(s.replace(/ water resources?(?= )/g, ' ')), twoIn = both.includes('water') && both.includes('sewer');
  const shared = !twoIn ? null : / (force ?mains?|vacuum|step|gravity) /.test(t) ? 'sewer' : / valves? /.test(t) || / (dist|distribution|transmission) ?mains? /.test(t) ? 'water' : null;
  const own = kind(t), net = own ?? near ?? shared ?? kind(s);
  if (l.geometry === 'line') {
    if (/ (trails?|kayak|canoe|routes?) /.test(t)) return null;
    // A name that says neither the network nor "pipe" (a street class, a survey line) is not shown as a main.
    if (!own && !/ (mains?|lines?|pipes?|pipelines?|gravity|force|pressur\w*|transmission|distribution|collect\w*|trunks?|interceptors?|conduits?|laterals?|services?|siphons?|segments?|closed conveyances?) /.test(t)) return null;
    if (/ (house|building|side) /.test(t) && net && net !== 'water') return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer service lateral' } : { layer: 'storm', noun: 'Storm service lateral' };
    // House connections are kept apart from mains.
    if (net && / (laterals?( ?lines?)?|service ?lines?|services?|taps?|wyes?|leads?|connections?) /.test(t) && !/ (mains?|service area) /.test(t)) {
      if (net === 'water') return { layer: 'water', noun: 'Water service line (lateral)' };
      if (net === 'sewer') return { layer: 'sewer', noun: 'Sewer service lateral' };
      return { layer: 'storm', noun: 'Storm lateral' };
    }
    if (!['water', 'sewer', 'storm'].includes(l.layer)) return own && own !== l.layer ? null : { layer: l.layer, noun: l.noun };
    if (!net) return null;
    if (net === l.layer) return { layer: l.layer, noun: l.noun };
    // A name that fits any network ("Gravity Mains") is what its service is about, when that is one thing only.
    const is = own ?? near ?? shared;
    return is ? { layer: is, noun: is === 'water' ? 'Water main' : is === 'sewer' ? 'Sewer main' : 'Storm sewer' } : null;
  }
  if (/ meters? /.test(t)) return net === 'water' && l.layer === 'water' && !/ (flow|rain|parking|pressure|electric|gas|station) /.test(t) ? { layer: 'water', noun: 'Water meter' } : null;
  if (/ hydrants? (\w+ )?valves? /.test(t) && !/ and /.test(t)) return { layer: 'water', noun: 'Water valve' };
  if (/ hydrants? /.test(t)) return { layer: 'water', noun: 'Fire hydrant' };
  if (/ valves? /.test(t) && net === 'sewer') return { layer: 'sewer', noun: 'Sewer valve' };
  if (/ valves? /.test(t) && net === 'storm') return { layer: 'storm', noun: 'Storm structure' };
  if (/ (valves?|curb stops?) /.test(t)) return net === 'water' || (!own && l.layer === 'water') ? { layer: 'water', noun: 'Water valve' } : null;
  if (/ clean ?outs? /.test(t)) return net === 'storm' ? { layer: 'storm', noun: 'Storm cleanout' } : net === 'sewer' ? { layer: 'sewer', noun: 'Sewer cleanout' } : null;
  if (/ (outfalls?|discharge points?) /.test(t)) return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer outfall' } : net === 'storm' ? { layer: 'storm', noun: 'Storm outfall' } : null;
  if (/ (inlets?|catch ?basins?|cb) /.test(t)) return { layer: 'storm', noun: 'Storm inlet' };
  // Lift stations pump sewage: a water map does not make one a water pump station.
  if (/ lift ?stations? /.test(t) && net === 'water' && own !== 'water') return { layer: 'sewer', noun: 'Sewer lift station' };
  if (/ (pump(ing)?|lift) ?stations? /.test(t)) return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer lift station' } : net === 'storm' ? { layer: 'storm', noun: 'Storm pump station' } : net === 'water' ? { layer: 'water', noun: 'Water pump station' } : null;
  if (/ (man ?holes?|mh) /.test(t)) return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer manhole' } : net === 'storm' ? { layer: 'storm', noun: 'Storm manhole' } : l.layer === 'utility' && / (private |public |city |utility )?man ?holes?( (vl|view|public|points?|gps|\d+))* $/.test(t) && !/ (water|telecom|fiber|electric|inspect\w*) /.test(s) ? { layer: 'utility', noun: 'Manhole (utility not stated)' } : null;
  if (/ (structures?|junctions?) /.test(t) && (net === 'storm' || net === 'sewer')) return { layer: net, noun: net === 'storm' ? 'Storm structure' : 'Sewer structure' };
  if (/ (poles?) /.test(t) && l.layer === 'pole') return { layer: 'pole', noun: l.noun };
  return null;
}

type Area = [number, number, number, number];
export interface Dup { id?: string; title: string; owner: string; host: string; layer: string; noun: string; geometry: string; n: number; extent: Area; review: string; lastEdit?: string }
const overlap = (a: Area, b: Area) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const size = (x: Area) => Math.max(1e-9, (x[2] - x[0]) * (x[3] - x[1]));
  return (w * h) / Math.min(size(a), size(b));
};
/** How much of a lies inside b. */
const covered = (a: Area, b: Area) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w <= 0 || h <= 0 ? 0 : (w * h) / Math.max(1e-9, (a[2] - a[0]) * (a[3] - a[1])); };
/** Words that set apart networks a publisher splits: gravity and force mains, transmission and distribution. */
const part = (title: string) => [...new Set(words(title).match(/ (force|pressur\w*|gravity|transmission|distribution|raw|reclaimed|recycled|private|culverts?|trunk|interceptor|combined|abandoned|service|lateral|hydrant|control|system|curb|detention|driveway|underdrain)(?= )/g) ?? [])].map((w) => w.trim().replace(/^pressur.*/, 'force').replace(/s$/, '')).sort().join('+');
/** Whether a layer is named as the mains themselves: an odd side layer never stands in for them. */
const named = (title: string) => / (\w*mains?|pipes?|lines?|sewers?) /.test(words(title));
const iou = (a: Area, b: Area) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const size = (x: Area) => (x[2] - x[0]) * (x[3] - x[1]);
  return (w * h) / Math.max(1e-9, size(a) + size(b) - w * h);
};
/**
 * One copy of each network, so no pipe is drawn twice:
 *  - same publisher, same asset and same part of the network (gravity, force, transmission...) in the same area: the
 *    copy with clearly more records stays, then the approved, then the newest;
 *  - an identical record count in the same area is the same data even under another publisher's name, and so is
 *    nearly the same area with a similar count (a county's copy of a city's layer).
 * Names and areas only suggest a copy, so `apart` holds the pairs ("dropped|kept") whose records were compared and found
 * to be different networks (scripts/check-us-copies.mts); `onCopy` reports each pair that was joined.
 */
export function dropCopies<T extends Dup>(list: T[], apart?: Set<string>, onCopy?: (dropped: T, kept: T) => void, existing: T[] = []): T[] {
  const size = (n: number) => Math.round(Math.log(Math.max(1, n)) / Math.log(1.3)); // counts within about 15% tie
  const best = [...list].sort((a, b) => size(b.n) - size(a.n) || Number(b.review === 'approved') - Number(a.review === 'approved') || (b.lastEdit ?? '').localeCompare(a.lastEdit ?? '') || b.n - a.n);
  const kept = new Map<string, T[]>(), listed = new Set(existing);
  // Incremental surveys compare new layers with the validated catalog. Re-running the
  // duplicate heuristic on shortened titles from the output can drop unrelated systems.
  for (const x of existing) {
    const k = `${x.layer}|${x.noun}|${x.geometry}`;
    (kept.get(k) ?? kept.set(k, []).get(k)!).push(x);
  }
  for (const x of best) {
    const k = `${x.layer}|${x.noun}|${x.geometry}`;
    const same = (kept.get(k) ?? []).find((y) => {
      if (apart?.has(`${x.id}|${y.id}`)) return false;
      if (listed.has(y) && x.n > y.n * 1.15) return false; // 29 hydrants listed for one site kept Salt Lake City's 6,893 out
      const o = overlap(x.extent, y.extent);
      if (o <= 0.8) return false;
      if (x.n === y.n && x.n > 20) return true;
      if ((x.owner === y.owner || x.host === y.host) && part(x.title) === part(y.title) && named(x.title) === named(y.title) && covered(x.extent, y.extent) > 0.8) return true; // a township's layer never stands in for its whole county
      return Math.abs(x.n - y.n) <= 0.15 * Math.max(x.n, y.n) && iou(x.extent, y.extent) > 0.8;
    });
    if (same) onCopy?.(x, same); else (kept.get(k) ?? kept.set(k, []).get(k)!).push(x);
  }
  return [...kept.values()].flat();
}

/**
 * Pairs that look like one set of records filed under two labels ("Manholes" as sewer and as storm): the same shape type,
 * nearly the same number of records and the same area. `dropCopies` compares only layers of one label, so these are
 * read by hand (usDecisions.ts). A meter and the inventory record of its service line stand at the same place, and so do a
 * hydrant and its valve: different facts, not copies.
 */
export function sameRecordsSuspects<T extends Dup>(list: T[]): [T, T][] {
  const beside = (a: string, b: string) => [a, b].sort().join('|');
  const fine = new Set([beside('Water meter', 'Water service line (inventory record)'), beside('Fire hydrant', 'Water valve')]);
  const rows = list.filter((r) => r.n >= 12).sort((a, b) => a.geometry.localeCompare(b.geometry) || a.n - b.n), out: [T, T][] = [];
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const a = rows[i], b = rows[j];
    if (a.geometry !== b.geometry || b.n > a.n * 1.03 + 1) break;
    if ((a.layer === b.layer && a.noun === b.noun) || fine.has(beside(a.noun, b.noun)) || iou(a.extent, b.extent) < 0.93) continue;
    out.push([a, b]);
  }
  return out;
}

/** Detections, barriers, ditches and raw exports listed before these were ruled out. */
const RULED_OUT = /mapillary|shoreline|qa[ _\/]?qc|for[ _]review|tv[ _]observation|attributes[ _]change|pipe[ _]?candidate|txt_test|model[ _]direct[ _]inputs|grant[ _]funding|festival|data.?dump|concrete.?barrier|hydrograph(ic|y)[ _]line|wetlands?[ _](local[ _])?inventory|water[ _]?(quality[ _]?)?classification|periodicity|ephemeral|water[ _]depth[ _]line|main\.drnet|trace[ _]cp|segment[ _]scoring|(^|[^a-z])signs?([^a-z]|$)|milepoints?|mile[ _]?posts?|geometrics|historical[ _]numbering|end[ _]treatments?|fish[ _]?passage|risk[ _]category|(^|[^a-z])bridges?[ _]*(&|and|inventory|[ _]culvert)|long[ _]structures|structure_all|traffic[ _]structures|potential[ _]?culvert|level[ _]of[ _]service|model(ed)?[ _](junction|pipe)|subdivision[ _]drain|contours?([^a-z]|$)|pavement|work[ _]?orders?|(^|[^a-z])owo([^a-z]|$)|bike[ _-]?share|bicycle[ _]facilit|(property|lot|building)[ _]lines?|(hydrant|pole|drain)[ _]?issues|surface[ _]flow|cross[ _]gutter|storm[ _]?sewer[ _]?background|pipe[ _]rating|(^|[^a-z])ditch(es)?([^a-z]|$)/i;
/** Street upkeep. A drain under a sidewalk, or a hydrant on a map of snow routes, is an asset all the same. */
const UPKEEP = /side ?walks?|snow[ _]?(route|clear|remov)/i, ASSET_WORD = /inlet|drain|pipe|hydrant|light|valve|man ?hole|sewer|water ?main|culvert|lateral/i;
export const notAsset = (name: string): boolean => RULED_OUT.test(name) || (UPKEEP.test(name) && !ASSET_WORD.test(name));

const PIPE_NAME = /pip(e|ing)|sewer|main|grav|culvert|conduit|hook ?ups?|drain ?lines?|(^| )s[dw] ?lines?|infrastructure|storm ?flow ?lines?|lateral|force|storm[ _]*(water)?[ _]*(drains?|lines?|conveyances?|leaders?)|under(ground)?|closed|french|trench ?drain|tile/i;
const PIPE_FIELD = /diam|material|matl|pipe|invert|_inv|inv_|^inv/i;
const SURFACE_WATER = /natural|lidar|creek|(^|[^a-z])(river|stream)s?([^a-z]|$)|(^|[^a-z])fish|hurricane|precip|isopluvial|track|shelter|response|snow|winter|incident|curb|slope|levee|bayou|channel|ditch|flume|swale|intermittent|open ?drain|county[ _]?drains?|regulated|flow ?(way|path|direction|line)|water ?flow|discharge ?flow|virtual|pseudo|power ?line|lake ?line|illicit|coulee|basins|corridor|major ?drainage|drainage ?(way|path|network|design|road)|road ?drainage|work ?order|[a-z]WO_|symbology/i;
/**
 * Whether a storm line layer is pipes. Streams, ditches, flow paths, county (open) drains and weather "storms" carry the
 * same words, so the name must say pipe, or the records must hold pipe facts, and nothing may say surface water.
 * `fields` is what the publisher lists; undefined when it was not read.
 */
export function stormPipes(title: string, service: string, fields?: string[]): boolean {
  const t = (/^lines?( ?layer)?$/i.test(title) ? service : title).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  if (SURFACE_WATER.test(t) && !/pip(e|ing)|sewer|culvert|closed|(^|[^a-z])mains?([^a-z]|$)/i.test(t)) return false;
  if (PIPE_NAME.test(t)) return !/hurricane|tropical|lidar|shelter|snow|incident|winter/i.test(`${t} ${service}`);
  return !!fields?.some((f) => PIPE_FIELD.test(f)) && !SURFACE_WATER.test(service.replace(/_/g, ' '));
}
