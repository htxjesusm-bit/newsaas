/**
 * What was decided about single layers of the nationwide list by reading their records (2026-12-22 and 23), where no
 * rule about names can tell: the same records filed under two labels, tables that are not utilities, labels the records
 * contradict, trial servers whose production address is known. Every id is a hash of the layer's address.
 *
 * Only scripts/build-us-catalog.mts and the tests read this file; the site never loads it. To change a decision, edit it
 * here and build again: it applies to layers already listed and to new ones.
 */

/** The same records under two labels ("taken out>kept"), each compared record by record. */
export const COPIES: [why: string, pairs: string][] = [
  ['Storm sewers, culverts, channels', 
    'd-c521b6af8a60>d-172dbba30e8b d-6d1d88f378ec>d-2a733d444a0c d-deea119f2fe7>d-50d5cd4edf05 d-9bf5a0d44a9c>d-399e51976eea ' +
    'd-03eb39351c1c>d-f393b485dde3 d-ee2c0ac1d306>d-13602766f587 d-c17c1789bc64>d-a2956db381e2 d-fede3377a8b7>d-063c741ad287 ' +
    'd-d1f0f5daa394>d-82219b1f0b03 d-4b9081a072da>d-2f15505f6dc6 d-571174584c8d>d-68971b8a0c8a d-f9a54bbf12ef>d-948b0180745c ' +
    'd-cc4c52d66aa0>d-4baab6ae84a3 d-07f2b058ffa5>d-f013eb419a90 d-f033aa7eee6c>d-cba77d1383d2 d-a11c3b3c9e54>d-3b8eb2a7728b ' +
    'd-5b653a61bf8e>d-ffaac7adfd8e'],
  ['Electric, telecom, lights', 
    'd-beb9a4553fba>d-d1dba41da190 d-1b7e9a649084>d-bd1166c16823 d-25842a9cf24b>d-c705ff43c7d9 d-e660d3abb536>d-a31cf6894512 ' +
    'd-f7632b580204>d-b83960bd41bf d-6ec973db2a47>d-b994d05ff73e d-b984a451c059>d-8ca7fe453c05 d-e0bda4c9f0a2>d-a623252bbdc6 ' +
    'd-cebe8ecc203d>d-cf9be379b076'],
  ['Hydrants, gas, reclaimed water', 
    'd-a2ffb0f380d1>d-1dd36c41dd6e d-0873013bf3a6>d-90544b65e094 d-ab62b65b3d8d>d-a3c52ab58852 d-2afd6474be15>d-793d5b1df05a ' +
    'd-249815523700>d-55b97d14483d d-2d97d4f06668>d-b8efaa2ccad0 d-1fe20176aefb>d-7adff36f4a57 d-b89c33aed31a>d-438e90aa6576 ' +
    'd-d60f1c6097aa>d-ceb8bce57a79'],
  ['Sewer points and pump stations', 
    'd-785056618182>d-8b35e1970557 d-c2f080ef8003>d-d7dc75bcf98d d-99ffc31011de>d-a3569f7bdd90 d-0400aa2c5f6e>d-a3569f7bdd90 ' +
    'd-8e612af6b05c>d-8980aebdf255 d-0a0d7d81afc0>d-ff046549ed50 d-427d731b531d>d-065b8686db08 d-9aedc3156367>d-3aade78b2bdc ' +
    'd-2e14e27d7336>d-02f625621c68 d-6548aed09b62>d-07f19f5cdce9 d-beb8cb4aa259>d-d36ff7a0e571 d-67a0cd093fee>d-f1ab4602b51e ' +
    'd-3350c073a1dd>d-919d572536a8 d-e68aaec41105>d-71bdea5114f3 d-f9423f1ca591>d-532e793c596d d-4b06dcbdc7c0>d-c3e36a2bc871 ' +
    'd-384b0e1e55d3>d-f895a8a9eb76 d-618d94628c56>d-572457200aa2 d-f9e76814cf57>d-c40523e70338 d-76c8267269db>d-ebb482a394c3 ' +
    'd-ec49ec154507>d-bb44b60daca4'],
  ['Sewer mains and laterals', 
    'd-6b76ce550d9e>d-02a375208fbb d-92a26196b35d>d-cb746d3636b3 d-efe02a152ad0>d-6a4628064bf7 d-da1a2f06945a>d-00d79546ef9e ' +
    'd-f1bf9361d61d>d-9639073788eb'],
  ['Storm against sewer', 
    'd-1abd778177a3>d-0d553bd5e725 d-ef7d0c8c06f1>d-6936e79e384c d-e30604eb79dd>d-f5e470ce11a1 d-b6b9f5dd3d6d>d-586a64838cb1 ' +
    'd-075bed1febca>d-9a472d79afd0 d-f922dc60108c>d-bf606a81a161 d-ed74d0e906d0>d-8c9bffcf17f7 d-2bea9b4082c8>d-8c9bffcf17f7 ' +
    'd-84fc0e73bef1>d-2713b9227d6b d-0d9589c7c9c0>d-7dfdbc2a5861 d-38c702fae537>d-0695606094f4 d-2ad149ce9a28>d-3b23f8b73fb6 ' +
    'd-2df253485fb6>d-4fad57714408 d-90439e1072e2>d-d8244e90fbd3 d-bb6949e5714e>d-e78f3f6c78ac d-4367c093774b>d-2a082890e33b ' +
    'd-ee7ee78c8ae7>d-950b88f27d94 d-eae92e9ab590>d-9f82995aadf9 d-9a7a159bf107>d-f468d8cc2717'],
  ['Erie, New York', 
    'd-193086f103a1>d-3563d165d835 d-aee38bda1c90>d-0faaa3430104 d-7f662d3072e0>d-d6b0d05789b1 d-58ff1b24eb45>d-6da982b0cbb2 ' +
    'd-e8d94e80d5d3>d-8d811be3c9b3'],
  ['Grand Chute, Wisconsin: "SS_" means storm sewer there', 'd-dc93aea2da42>d-193b2d33b95e d-0ae1010c3c97>d-2ae4df1ac842 d-e0671d8098e1>d-7225bc1fc0c1 d-5128a723cb42>d-2d9ed4eea582'],
  ['Water against sewer', 
    'd-5526de5f5d0d>d-ae878a3ff582 d-83d8e7e11422>d-6d227160952a d-e503e4b0201e>d-30c3f90907b3 d-23b5b8622d35>d-23c38429aaf1 ' +
    'd-ca85a97e0fa8>d-2569e391c041 d-e78ec896977d>d-af7cf7cd3778 d-fccb7c190e7e>d-ed5d546074fb d-a10bd8cf2cc1>d-6697a21d1c40 ' +
    'd-23f607eb906e>d-eb4f30bc8af5 d-ffb50eb528c9>d-89acf875e871 d-4b1d145ce733>d-553a05027e66 d-1fcc4b0a5110>d-260a783b6799 ' +
    'd-e7b017a962cc>d-18a6f6a568b0 d-d531b776f4e6>d-9a65360562aa d-b4977f65b63c>d-918f18256490 d-2c2082a2a25f>d-b47f16b5577f ' +
    'd-4690f8d6f77d>d-6de9e976a91c d-69ed00cbe773>d-2b3cf9c3b6d2 d-eb5527cf4f59>d-30f3fcf771b3 d-a59de86b461a>d-8d45f47728cc ' +
    'd-0b4359705760>d-e8c9bd587c27 d-5c5b9bab2208>d-542b1e4dbe62 d-175ada434692>d-ce6337d5df77'],
  ['Water mains, services, inventories', 
    'd-7f544f851844>d-91e64b043358 d-57bac79f57bb>d-da58d8395c80 d-da2de219b104>d-30ecf017476a d-4c5ff3535200>d-7132b2a2ba9e ' +
    'd-3d34a537abbd>d-32fde55142c9 d-637f05c780fc>d-2d9fdd6ac81d d-4ef9499a65b1>d-dc77f2ba1b05 d-b07472cec04e>d-7d0d0e68a588 ' +
    'd-0cbd920856b4>d-6b6e03a46ae1 d-4d2a8bcef678>d-4bf53a25dc1d d-bd6adb3f339c>d-a109b57d7088'],
  ['One of the two did not say the utility', 
    'd-ffffc9b4f527>d-304d28e0f257 d-12174ce1e8d4>d-00fa6994d023 d-b2dba82ce5f2>d-78659bc4bc81 d-fe96169d9b12>d-4d0fef71dc0b ' +
    'd-4b5c4d9145cb>d-6d5a10f53a2d d-af787d17c526>d-9b95864444da d-a22fd9399603>d-d40a562e156b d-8dec602d39bd>d-be0dd62f55cb ' +
    'd-4de24db8c85c>d-b120725e9e52 d-e2031adf22ec>d-9c23fbfbbf29 d-ed04d08160b8>d-34f1b58ce793 d-c3411fc16d3f>d-9f82995aadf9 ' +
    'd-ac054421f541>d-9784f828c910 d-193e9c396911>d-5314491ddf3b d-824c72e09ad9>d-0425bd90c020 d-bef17b4329b4>d-27a7e1e24c8c ' +
    'd-bf6d905b8ebe>d-c4fd8cf87e16 d-a963ca912d2d>d-28a491bf733b d-3e7e7d47bb76>d-1fe99b7dfc80 d-97914468572f>d-35c288f1753d ' +
    'd-c5a44b0ffe5b>d-d5f29fd238c9 d-f1dfe79128e6>d-e959716ff519 d-8cc428943096>d-f91df161938c d-bec1511bb2ee>d-7a0750714992 ' +
    'd-f1d90102eb5e>d-6042fbd519da d-43ad8c506d9a>d-b62387412a13 d-7cb39f4094b1>d-973cd69a36dd d-2e7b928ab228>d-7cae470615bf ' +
    'd-1626a8a766e9>d-9539c90b0f38 d-2c21cb60aac0>d-e29d4c469345 d-471582964e44>d-08186baa6274 d-193729ec14ca>d-d563c61b375a ' +
    'd-65eaaf2cffa9>d-55c8c8021b0a d-b7d53b3a1123>d-78b9b2cc70b8 d-36a8222c43c2>d-2df1909ad43d d-08168095a145>d-b52971adba10 ' +
    'd-799d97036b8f>d-5ffdb0b10c12 d-53b1641ddc51>d-db2af7f4457c d-cb5a4eb0db5f>d-da86faeaec3b d-15f2433f48ae>d-24d33f7c82cf ' +
    'd-b4aa8fd52955>d-cc1664d22499 d-fc95de0242a2>d-be9a71087dbd d-f3722fffb9eb>d-79cff941f1b6 d-c8b56a56e14f>d-c6ec94799401 ' +
    'd-2ea1ba803f36>d-0d05aa5fcc69 d-4054aae32271>d-645ac386a5cd d-63b22480370e>d-ca8fc5bb9fd4 d-df3bd3478ec1>d-e81a0904669f ' +
    'd-74ed31cdc453>d-96e52ad2d7aa d-a49bd71116f0>d-17dc86d7d198 d-8f2bad8e9236>d-bfc604f06575 d-5bac96ae338d>d-8a72a2665c60 ' +
    'd-29f48326ae7d>d-2f45ddc7680a d-d8c241f326c6>d-cd3555b29c47'],
  ['Copies found while reading unclear names', 
    'd-e5970749bea4>d-ffbd858abbd5 d-222dd8991b3e>d-60b3f122772e d-7983395dd9b8>d-d6a747d78934 d-9b50120815bf>d-b2428fca82dc ' +
    'd-d99fb10a01d2>d-a911e6519844 d-3db9d3895861>d-551847e9810d d-0f7add311780>d-da43ff87b611 d-a584b4b1cff1>d-96ad4f59461f ' +
    'd-b1eb8c52118e>d-96ad4f59461f d-06224d4b54b0>d-c2354d4ea4c6 d-f3026960c0a1>d-c2354d4ea4c6 d-28117c5314d7>d-5a9dee9a1415 ' +
    'd-3228c33ea41c>d-b50b7b2b125d d-1d40a272a482>d-b50b7b2b125d'],
  ['One layer behind two addresses of its publisher (map and feature service, or the same numbers in a sister service)', 
    'd-4aedd160c06c>d-577dceb61092 d-89cfb2fa9139>d-64cfd8cd167a d-00bd1130a4b5>d-fcabbb62ef43 d-bb70b31a3ef8>d-fc2109508f92 ' +
    'd-bf72e10eb904>d-760c7feaa4d7 d-157eef4040ee>d-b7916d189390 d-d415ce8d1b7c>d-9b8d3837bea6 d-dd29f86d3dc3>d-ee4383af55ad ' +
    'd-35e2b5f13d1c>d-c95c2e209c92 d-9909359bc730>d-f3bcad2a213d'],
  ['One layer behind two addresses of its publisher (map and feature service, or the same numbers in a sister service)', 
    'd-c6fd05035f40>d-7b8c2820dec1 d-657cee766855>d-402b6c530555 d-fa9f813b60aa>d-96c9718aa955 d-e1d3f04abf3d>d-96c9718aa955 ' +
    'd-dbfa8e19d149>d-96c9718aa955 d-37199117c37c>d-96c9718aa955'],
  ['Older or smaller copies of networks read in full on 2026-12-23: Pinellas County, Racine, Lincoln, Tyler, Harford County, Biddeford, Gresham and others', 
    'd-b01abbc71c1f>d-439171bbfc80 d-7363805ecb2c>d-96e4f4cb81f0 d-3cbc9ccfc08c>d-dcc64ffd901a d-c52537b14e7e>d-d2e3c1a60c82 ' +
    'd-05727328afff>d-59c04e4af75a d-043745b0d7f7>d-26827f7ba97c d-c20d386222f1>d-adf423a94155 d-d26536f765f7>d-cc27d65f5475 ' +
    'd-93c183acbb06>d-04414804a05c d-9a33892df029>d-f85d0dca358a d-6eb89511defe>d-e7268d78956e d-89279f9dbcd6>d-309d3edd90b9 ' +
    'd-b354c8f05228>d-a42265f82988 d-dab42549485b>d-db08f7ee6826 d-135996f18df2>d-2415d92e400e d-856101750a1d>d-460343a82486 ' +
    'd-083edec45c8c>d-26cfa553eb94 d-3a949a4143fb>d-aa13f10c13fb d-ef0a275bfef9>d-aa13f10c13fb d-452c0448f814>d-aa13f10c13fb ' +
    'd-d68065aa589a>d-2295f6698303 d-592de9881dd2>d-2295f6698303 d-0d0458be404f>d-153f5bafd8af d-cce950de4aa2>d-a4e3e10b7996 ' +
    'd-6cae296c5a06>d-d0606bd50051 d-527f037d345e>d-d0606bd50051 d-ce7700f3f30a>d-f3b6a41ae90a d-06ce76fe9bcb>d-34fa3808ce66 ' +
    'd-d766eb921482>d-34fa3808ce66 d-c71bcf59865c>d-dfdddec9f3f4 d-128831d8a029>d-5252648a64f2 d-4070b093a432>d-ec568da300d1 ' +
    'd-50f18ed7144c>d-9623aefc53c0 d-ba98960b1511>d-e4311d5a02c2 d-c106a6a1d826>d-57dc2330c836'],
  ['The sewer network under a storm title (Lynchburg), and storm manholes listed under both systems (St. Charles, Missouri)', 'd-10d5d76d2478>d-be71e47224e5 d-3bbef4a44a9c>d-1594d9894deb'],
  ['Older, smaller or indirect copies of networks found in full on the agency\'s own map server on 2026-12-23', 
    'd-49ac3dd6deb2>d-72fb71c771dd d-bfe8b4ea16e1>d-17d5fdb88e4e d-cd1b41b13506>d-9785199ddf0a d-14a08744a3f6>d-e46502b95247 ' +
    'd-04b75c460392>d-e46502b95247 d-dc6a9deb8597>d-9c4714dcbc4f d-7c217626f1ac>d-56827118154a d-d456c0b4ccd0>d-55349d56f36e ' +
    'd-77c208d4c6c6>d-7b9145717eeb d-33a1ab712757>d-eac1a233b2e5 d-065bda1e1ae7>d-7d8da49ae7d0 d-70552ab66ea0>d-7d8da49ae7d0 ' +
    'd-6571084403ff>d-2c128da25d40 d-3d9ac3a48705>d-1f55ae19ee50 d-34a54073e046>d-9d2021782f89 d-4b9d0a12ea29>d-a7d48bb25200 ' +
    'd-9250c61610f5>d-94de42faa700 d-0ea33e060058>d-94de42faa700 d-a3468b4232b0>d-5f0abde6dd89 d-00d15ae2f315>d-f58b0219d4b5 ' +
    'd-30a9091c6b40>d-238fd227e853 d-68b6d9dd137a>d-238fd227e853 d-8ab0d63858cf>d-cb3d02859b2b d-fac55976eb27>d-c36ee012fab0 ' +
    'd-afdb5fb2ea20>d-b67aabd9ec16 d-01b5b0b9bebd>d-b67aabd9ec16 d-63ebe783ca8e>d-56677d9e8f43 d-0f1c9ced309b>d-56677d9e8f43 ' +
    'd-36f5758870c6>d-195397477902 d-c5bbeb3c3e76>d-8a7a16e9babd d-27c642bb673e>d-355b233c74f1 d-0e9826b5d133>d-f9a5bb4f68c7 ' +
    'd-12d8db1e1d45>d-f9a5bb4f68c7 d-10254f6acc38>d-60f36b07e49f d-bbb4daed6228>d-def6262421e0 d-cb17e4807c4d>d-3b7ef45f9a82 ' +
    'd-d4adb31d6376>d-2ae65625adcc d-7af390b82ddb>d-2ae65625adcc d-eba353bb9349>d-f1dd7c89129e d-1cc5dff31972>d-74a6b0a8c951 ' +
    'd-2521d49e834d>d-1a2f0dd35838 d-ca97383eb210>d-3094063efc45 d-a9d67e6cb279>d-e07ac8718a20 d-acfac045630b>d-3b8e47be1e37 ' +
    'd-fe985166f65e>d-fb21af7c2852 d-cf37edade1b0>d-fb21af7c2852 d-8eaa3586ed32>d-fb21af7c2852 d-09f59d5e305d>d-358931d82d7f ' +
    'd-ba0e6fc0c8e2>d-4587f3e66a00 d-bb456bc23499>d-3094063efc45 d-6eae0bbe5493>d-82dabd5d43c1 d-24bb1ac30ecd>d-c7fc4b9c0cc4 ' +
    'd-77c7b841148d>d-f7af59ab52a8 d-47f9eade71c7>d-3c89f9108e55 d-d5d7180aeb00>d-3c89f9108e55 d-7f100ad4d900>d-ad3b33bd9576'],
  ['The same records under two labels, compared 2026-12-23: Corona\'s fiber, Columbia County\'s pull boxes, Butte\'s storm drains, Little Rock\'s and Springfield\'s sewer manholes', 'd-0581feabb870>d-04728eaa3656 d-29f222683cd7>d-266aeb8cf7c1 d-b1ed62eb8ef7>d-e29d4c469345 d-0fa7b087dc62>d-c40523e70338'],
  ['Manatee County, Florida: the copies whose server has not answered for days, found again on the county\'s own portal', 
    'd-3588cada87c7>d-18126e7a7f5e d-a63e54ab40e2>d-246612a4b5a7 d-d5f076fabf35>d-8fdc3bfd25bc d-a89326083b13>d-fc700f8669cb ' +
    'd-25a38794af71>d-6d850413f5be'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 
    'd-6c5685e31bc7>d-6fbe794adc01 d-3255ebd4a880>d-baa8705095f0 d-66912f83a741>d-e075a1754b81 d-fb4a6a3f17a0>d-3dd4f5e99b25 ' +
    'd-ce25aa7ed4dc>d-78a1792d6294 d-bf12ce960512>d-33a4bf8f4a97 d-a845d250811b>d-33a4bf8f4a97 d-32a474fd3570>d-ded15be4d9c7 ' +
    'd-abea0af207cf>d-c22c7616ab41'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-deac491e1bca>d-cf93836d70bd'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-2d5a957b6394>d-a9c73ce8e957'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-75426897698e>d-238fd227e853'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-bbed414372e7>d-3b7ef45f9a82'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-ea4a081e5be2>d-76f1640224c6'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-18c4c8231ab4>d-fab039f0fa72'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-2791488870a5>d-4c3246dd218e'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-b31727fa6aef>d-dc2dd12774cc'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-348c07522045>d-8d49e3c2f669'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-4d42d7f09060>d-8d49e3c2f669'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-9cb0c080b64b>d-78084c66ef17'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-5cff920ab43d>d-78084c66ef17'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-e83de6d7cb23>d-b5da3fb89f09'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-e03cec698058>d-f73f9af89c8b'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-8c4e48ecb03f>d-ce542e5d29a4'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-becb16bb2d87>d-358931d82d7f'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-1e73b74bd209>d-764627ab94fe'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-176ab749c9d2>d-eb6ea888b3ea'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-da8d4ff97add>d-c300f6d93508'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-b710901bbd2a>d-645ac386a5cd'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-9b3daffa4604>d-b5da3fb89f09'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-123ab50327c0>d-78084c66ef17'],
  ['Older or smaller copies of networks found in full on the agency\'s own map server on 2026-12-23, second reading', 'd-ec85c21ef762>d-7e3ab147a474'],
];

/** Tables that are not a utility's assets, may not be used here, or show again what a hand-connected source already does. */
export const NOT_LISTED: [why: string, ids: string][] = [
  ['Esri\'s own demonstration account ("ArcGIS for Water Utilities"), not an agency\'s records', 'd-3f531cb1fb60 d-b94ca3a48070 d-016c61322230 d-b8e7625be975 d-357779a688e2'],
  ['Open work orders, issue lists, projects, questions and programs, not the assets themselves', 
    'd-b44a54b89f6a d-3ab6ad6c0332 d-8e9f31bf5830 d-a1d188d9f42a d-d75b263136d2 d-f516c665ccd5 d-7033b4744873 d-14fe2a1b2645 ' +
    'd-f6f7d0564645 d-a9c63641cd7b d-cf16d1afd6c5'],
  ['Address points, permits and lists that name owners, with nothing recorded about a pipe', 
    'd-3ade3a5b7a72 d-54d1bf80b9b2 d-0bc64329cb67 d-716a9796b87e d-c255707f9650 d-3897af04160f d-3dc5cda26fa7 d-22b88c4d146c ' +
    'd-80ece2131b6a d-5042c5be3dd1 d-ab62b3b95117 d-7cf7edcf804b d-a110f00491ce d-f046266b15e3'],
  ['Streets, curbs, sidewalks, lot and property lines, routes, buildings, bike stations and contours filed as utilities', 
    'd-5c61f1910be3 d-4bd279f97a41 d-866c571bb2bd d-76bb4d116365 d-10fa9344fd41 d-ab6b2af4a55c d-e7b77d7dc226 d-d544bbb61eba ' +
    'd-2981c409aa22 d-ee76a838b124 d-bfa057c67124 d-6c1cef63437d d-ae2b1d41bde1 d-a4d2cf70519c d-5ee2b92329ac d-aad9708ec79a ' +
    'd-d92fa5439e84 d-77a4671a7249'],
  ['Drawing lines (arrows, leaders, text), generated or planned routes, and pipes inside treatment plants', 'd-84b4dfdaa838 d-cdc4eaaa6107 d-dd89719e4b68 d-4f91dda2706f d-88fe51f72ab5 d-293f7eecc746 d-d039b6686cc6 d-9909138552dc'],
  ['Expired, unlabelled or unreadable tables', 
    'd-7ae367efa375 d-87ee198695be d-3fb3a5d18362 d-c9b4d43418bb d-8e8a20d38e51 d-09c6fa12274d d-14aa9b5baf38 d-52b62da39007 ' +
    'd-665ca9551330 d-3df83976e638 d-18b797833c67 d-a5d8d6575fb7 d-dd01191cbd33 d-c586b8810d7f d-a63c73b72c21 d-f7a3e8a62788 ' +
    'd-b15f165c0874 d-8d76f97d4f63 d-68f9d5c7d45d d-b20a38d71c96'],
  ['Copies of a network shown live from its own source (gisRegistry.ts, electricSources.ts, fiberSources.ts), compared shape by shape', 
    'd-849f23ef4a6f d-e43ee05357a2 d-52873c21463a d-5af193bff8eb d-7ec0e91f22f5 d-d80aa39788e2 d-6d3c69653a80 d-2dadb3059712 ' +
    'd-23090733a9a8 d-ff9a44661aea d-9127acd7635d d-ef54d3e918fd d-2409fce27249 d-6c9e1973f50d d-f27fc5e950b3 d-acabb8594427 ' +
    'd-44ee7826c22c d-0692abf02c9e d-5809bdff54e2 d-9059850a6212 d-0785c1fd067e d-aed0dddb2896 d-89fc4e233f1d d-7be97b58f6fe ' +
    'd-5cf22c5c9c8c d-e48ee30c4767 d-83f29d9e4ca2 d-58363af5039b d-07d65374536f d-8fdc374ede8a d-1dbde8aae9fc d-0ba2f390d458 ' +
    'd-6ff23ed0661b d-dcbf1de4544d d-36ca606aa862 d-a5a09b659375 d-5f90df4ec50c d-8905697f1198 d-8cc43f5c60bc d-ed44aae6c3ca ' +
    'd-3c28b21333c4 d-340181b6c6d6 d-ad0742ad5232 d-e122c0d8e908 d-68c3fe4208b5 d-fab552c6ed2c d-89b836fa276b d-d6637dd5f57f ' +
    'd-573ffe0dbc3d d-c8d2fca75fb8 d-0e88d5836516 d-c90a82fa65b5 d-c7f2b732aa39 d-8654d1f1ed8d d-c550319635b7 d-5164dea01d53 ' +
    'd-b78a19fc30c6 d-f63310f34532 d-7cc23050a612'],
  ['Smaller copies whose fuller layer was found and is listed instead', 
    'd-7d7216178a7f d-11717e21ee41 d-307210bde651 d-46ee45d213a9 d-b3cfb022d1f0 d-86a8f993fa30 d-a6753742f2c9 d-d767fc265e31 ' +
    'd-2a43a89d3cf4 d-92758083b905 d-3beb66d4d48b d-31c581bb3852 d-7e62a1ba44d8 d-36a7cccef8dd d-7f37679ce201'],
  ['An engineering firm\'s account (SGM Inc.), not the towns\' own', 'd-663641f61b90 d-81d3b14f98d0 d-c1b1cd0bea2a d-4fd43c041e10 d-10ded2517bbf d-a8cdcd4575c3'],
  ['Reclaimed water structures (flow meters, pump stations) filed as sewer structures: no label fits', 'd-c9e85f49ef2b d-dd73729ef993'],
  ['Station marks along an aqueduct tunnel in California, not a storm inlet', 'd-e7cbd7e5f5e4 d-32b382d59289'],
  ['Maps the agency marks as not for the public: Pflugerville, Texas (NonPublic) and Greenwood, Indiana (interoffice)', 
    'd-2f300c104d46 d-7a08474cc514 d-808805a4ca1d d-b0f0cbe2cee9 d-50ad88348a46 d-19619240455d d-76400436c2d1 d-fd1d7c5f436a ' +
    'd-6cd3611a0edb d-7771d7ceb571 d-9776c281ed6f d-be51e09b9930 d-a6c25575ac05 d-543e0c0aae5a d-14e0000eb08b'],
  ['Notes that keep the data inside the agency, read in full on 2026-12-23: Kalispell, Montana', 
    'd-02aa5feab0ea d-0b1de0bdb3ff d-0c5054bcc3da d-13146ec9131c d-168efed20ea1 d-1b9944ca9e3b d-2cb3af482854 d-35c0dbe263fd ' +
    'd-3b3586dc395c d-3d0c327e1b07 d-3e7ca17b8105 d-574a7c9640ea d-730878d94ee7 d-76d423f55749 d-920112562023 d-9a57e9646c65 ' +
    'd-9acbba443c11 d-9af97864551d d-a58a4ad073a1 d-b8dceaf53812 d-d4ab9243b9fe d-dee6db6b6483 d-e1ca25b924ad d-e2881b690cf2 ' +
    'd-e69e908d567e d-e9655aea0919'],
  ['Notes that keep the data inside the agency, read in full on 2026-12-23: Billings, Montana (its internal _INT services; the public _EXT ones stay)', 
    'd-072e11c82707 d-1675e1bfc304 d-1db0d697631a d-23930a2cd51c d-3a0837128b15 d-3b639e7eecb7 d-5a3f4928b513 d-5f790b56bb0e ' +
    'd-68de766abc86 d-77b028040811 d-8e72d8878c3d d-92580e999291 d-98aa9d005783 d-a71378a7f243 d-ac70f699f36d d-ba3d5818b9f2 ' +
    'd-c7e1f7b1b030 d-d055521b87d5 d-dcbdf1d68ccf d-e9d1c2ca7de1 d-ec7238bc7e8a d-eca13d080aa2 d-eea017178696 d-f6ab7b04556f'],
  ['Notes that keep the data inside the agency, read in full on 2026-12-23: Cottage Grove, Wisconsin', 
    'd-001f95a4a139 d-11ff7f188533 d-2f33b18cd340 d-366809fe467e d-3687cce25eca d-3a3cf29d0fff d-3f779504f61d d-41822183ea3f ' +
    'd-6624ff09a421 d-684067f4a649 d-7f8f9c575c3f d-87ee0dafcd06 d-8ab96e0a8206 d-8b612b1713d6 d-8efb0c116d38 d-a9d613ef02a7 ' +
    'd-bd901a8d7985 d-c66b751ec86d d-dbce09a51e9e d-e7564657063d'],
  ['Notes that keep the data inside the agency, read in full on 2026-12-23: Wilton, Iowa (Muscatine Area Geographic Information Consortium)', 
    'd-010efede5c0f d-4b05bf5ae604 d-4e6265399873 d-7baf5d525586 d-95dd8e72ae91 d-9d363676882c d-a22062e487bf d-b0724380360a ' +
    'd-b2e013abda31 d-e025a65572f7'],
  ['The same kind of notes at 62 other publishers, among them Seattle ECI, Tuscaloosa County, Hamilton OH, Orange County NC, Greenville SC, Chesapeake VA, Montgomery County MD, Ann Arbor, Grapevine TX, Colville WA, Bedford County VA, Prescott Valley AZ and the Metropolitan Council MN', 
    'd-684800523513 d-6d5b0fed7f38 d-7740475392b3 d-87cac2ae40de d-8f08564b649d d-91266d994619 d-c6005f8ddf2e d-0407851be7f9 ' +
    'd-8cd256045789 d-8f4c49ad72c3 d-9461e5ac62ef d-a19df9f00ce6 d-baed47e3816e d-13fe187391a2 d-7015f4fbd840 d-c07ac21dd2e8 ' +
    'd-c54e5142eac5 d-dbc711ef1867 d-e9afa50b2043 d-23b006e1057e d-53c4a65cd081 d-6aa7174ffdbd d-a291caeabc61 d-aa6a15fce391 ' +
    'd-c2455d070263 d-411193fedbed d-43490557df20 d-ac9856df11ae d-c1f819bf480a d-d709a424a2f2 d-381c5f9f10a6 d-4e9bf99367d2 ' +
    'd-6ffb8a4a4cfc d-8140831ab954 d-a4343eb0a095 d-0169a03cae6a d-173ae2fc717a d-599aeb27ade8 d-a3264144638e d-baad00fb4791 ' +
    'd-09a3c792d4cb d-358dc0b3a24c d-62b1bfc7ecde d-770d35a9f51a d-811f13934265 d-19867b26554f d-20966a18be69 d-632f087597cb ' +
    'd-bb1ddfe43ccd d-e671042eeed0 d-2975f1607951 d-42e4a5d0d772 d-6eafe5272987 d-9b63751d4fa5 d-e54c7b6c4542 d-12720a7679e4 ' +
    'd-1b256fda7093 d-340c25396a55 d-f4663120c46d d-87edfd1510ee d-b738b4b286fb d-d0c07afdd032 d-eb908f1223c4 d-1063cb51350a ' +
    'd-4a0430f749f4 d-4c08e09db2c9 d-a2c35d3a5de0 d-501698c6d1b3 d-59eda9cd59ca d-6474107c37fb d-fc19f32015f1 d-66bf5022e067 ' +
    'd-87062bb1baa1 d-f28a6b9dd98b d-150237e330b3 d-448eb3c7f781 d-e098ecc54715 d-4c75f56247b2 d-65c52ac50ec8 d-af7bbdcbf13f ' +
    'd-235709cad851 d-644720abd397 d-fa3603ecdedb d-4674afc6f056 d-90cdeddeb55a d-adf631b3f85d d-73ff653fc830 d-b342e020c342 ' +
    'd-c6502ab05d28 d-25bfbe83ccef d-badc75a24a75 d-a8ac9c9c2041 d-c56f76264652 d-2fe372e37cbc d-ab50b1baa35b d-2e4ef44638f6 ' +
    'd-91b126c2e5c5 d-41614b8736df d-96ad69b4099f d-122a82ffa50a d-8d99e0362e71 d-09e6e5cbbaa3 d-1fa8e87cbb63 d-809989fd65bc ' +
    'd-aa57ec346d4f d-a99e20bb2816 d-fe0e67b99f38 d-5e5bf03ac69b d-d4b817efbe11 d-2b2036f9421b d-86716edf4743 d-6fd51509c3b4 ' +
    'd-aabdfa5349a9 d-a59b7584a23c d-afe16c8b5282 d-a046b5eb0657 d-33b2a021d93b d-5e98006f1242 d-1f4ce71dabd2 d-e43f03927bba ' +
    'd-c3af112ae31e d-95a765dca753 d-3422b6e553c0 d-1ee90160aa9f d-b72245d9c99e d-827b1ce766e1 d-72b00efe9779 d-9d0627eb731b ' +
    'd-486badd02a70 d-a39efb28f39f d-205a7fd9eb53 d-6a36f58f176b d-6c71e81dc2bd d-6c6cc2bc3819 d-a3d5dd6dd3c9 d-43c11a9529d1 ' +
    'd-5d835c255b68 d-70c5a03cd423 d-8bc34a97cb97 d-071d720e7926 d-18023172cbe1 d-9da3d07e203f d-933204fad54e'],
  ['Older or indirect copies of what the city’s own table shows: Omaha’s storm sewers as exported for a risk study in 2022, and Miami’s inlets as seen in street photos', 'd-165351d4cc94 d-8de3499b6c2b'],
  ['Survey linework, not water mains: brush, fields, fences, pavement (Sunnyside, Washington)', 'd-c98a7d2a44e9'],
  ['Rivers, lakes, lot lines and pipeline mileage marks under a pipe\'s name (Washington County and Stewartville, Minnesota; Milliken, Colorado), and streams that run through a pipe (17 lines)', 'd-bd9bcd02f9ea d-ec9926b7994c d-ef827a3918bb d-cdc648de2b28'],
  ['An irrigation company\'s pipes, not storm drains (Springville, Utah)', 'd-38aab1c3c746 d-ae487fea9b2a'],
  ['Irrigation pipes, maintenance lists and flag poles, not a utility\'s network', 'd-bde93849d0b5 d-eb1b71fc224d d-ff85c3bba65d'],
  ['Terms that allow internal use only or forbid resale: Lawrence, Kansas and Lancaster, Ohio (read in full 2026-12-22)', 
    'd-bbe0ff5514e6 d-942565013348 d-55a666cc8168 d-759277f8c6d7 d-4f45e1e5d514 d-a63a67a4c6fb d-122b599aec4c d-285a8bedd14e ' +
    'd-41dcb8b56840 d-2461ce1e08dc'],
  ['Drawing text beside the real manholes (Richland, Mississippi); linework without any attribute, far from the city\'s mains, a sixth of it closed outlines (Clearwater, Florida); a sewer model with planned pipes beside the city\'s own mains (Bozeman, Montana)', 'd-1e6e0dad5ae4 d-88b24f82fe5f d-48fd61903f46'],
  ['Made for a vendor\'s software, and its server was offline when its terms were to be read (Huntington, New York); look again when it answers', 'd-65a268879c99'],
];

/** Labels read from the records: sizes, materials, the pipes they stand on, the publisher's own notes. */
export const LABEL: Record<string, string> = {
  'Storm structure': 
    'd-ddb6614fb329 d-a747ae3edde6 d-95a69dc5c7b4 d-01a01cb9f836 d-0bf1bba8197b d-65763a0b0d8e d-2acab45be9da d-fd2a312f97a1 ' +
    'd-d6445377fe51 d-ba21d7e715ef d-64ab75ba6ef3 d-6bd43295cf9f d-3971d7e234c1 d-3636b3094248',
  'Water valve': 
    'd-fc0770253837 d-b093a28f3803 d-4b4250f5a55e d-ce6337d5df77 d-83e485951e23 d-c9acbc401838 d-96c8776f3e5e d-4d82760761ed ' +
    'd-b5d838153f0f d-4449fc705223 d-400ce3ba6ede d-a8cfe1b3b610 d-310540e539b5 d-c209994f43a0 d-0748e1b94b96 d-f49d255cce80 ' +
    'd-f78ecb139845 d-7b79a27e4c83 d-9c36275b82ec d-54ad88773397 d-074539f93ec5 d-e0180018384f d-01eeebeefff7 d-3c48421ef218 ' +
    'd-df65da1678ef d-1583bc37b59a d-6e1e7518f5af d-046f04362b10 d-de84970cf237 d-7d4398690040 d-57bd425003f1',
  'Water service line (lateral)': 'd-adeddd507c04 d-56dc7e7adadb d-a616d782de44 d-b6837130dee8 d-7eaf47d57829 d-4974e1a2c4d5 d-2950b1ea3779',
  'Water main': 
    'd-97cab8ad785c d-e76f1220ffc9 d-06956a713e88 d-d38365544969 d-94d07b7b10ac d-9b4692a27969 d-f7162a46cfa8 d-fcf27f045c13 ' +
    'd-b8889feaa879 d-9d682d2383a0 d-4196973b4701 d-7b2efec4bfda d-bb5a9e1de114 d-cff5861bd427 d-c9dab1fd5e7b d-61421bf0531d ' +
    'd-dc4691caf84e d-425dd30fc000 d-132ea2c980be d-c2b7b30450ec d-2bc90b672245 d-feed800e7437 d-0e3f0388b90b d-2da628197b37 ' +
    'd-9c6e840231ca d-cd5095f20d82 d-d7a2f3809ed9 d-d60616e57742 d-48ee246ae140 d-f8018b7f1912 d-6052a6f9a4cd d-7b96f9dad41f ' +
    'd-e86883305333 d-292fe930548a d-ba8584a1040c d-2e859feb0770 d-0cee1a5dc701 d-bba57fcbb17d d-7fc82634629f d-6fdc7ac07f97 ' +
    'd-e75ea2a60203 d-b0e5bb172f8f d-e3111c526f95 d-757370181293 d-c472bee50748 d-ec8a70c1d67b',
  'Reclaimed (non-potable) water main': 'd-1b8c1f91d453 d-2d8226a73201 d-ed97545fefc2 d-7b51db811dac d-eb76457ac9d0 d-fab039f0fa72 d-db06e3e77d74',
  'Water pump station': 'd-7b7266178f51',
  'Sewer main': 
    'd-de48a2242d27 d-15e54a8eafb1 d-f2bd86ce52a9 d-2e7d40bac4d8 d-92aed919854a d-4b0be885464e d-80f62365a4f4 d-540eaeaed734 ' +
    'd-ffc348b7c6c2 d-e769d40f755a d-6c35851f9220 d-bb0d19e32af5 d-c5ec96ae0301 d-d529a3cf9081 d-9f7f4ba52086 d-3066483dac49 ' +
    'd-212e8db438f4 d-e1b4ff9731d5 d-8d6081613a56 d-2badf8f45dca d-e2e3b1885e38 d-0b22f8fd10ad d-c35ea757053a d-2d7af1d7a8fd ' +
    'd-4db1f36c33ea d-aa6b2d0d19c3 d-6d1ae770da31 d-e45a3238c8a3 d-064a41952aea d-b0618767e761 d-3db2fe9be092 d-e686e308722d ' +
    'd-7de0cb5adeda d-664142e6cf5e d-e8ee3b21f980 d-1ef0beb5d070 d-a131d527fc02 d-8ae7079dd6d5 d-1efd1fd61b71 d-14c011ed3665 ' +
    'd-3094ce7807c9 d-8ce4ad22de86 d-218a419c51bf d-07d99485376e d-a4b9c0680007 d-e65a4c2cf364 d-83092e6b8b26 d-85093e6b5d42 ' +
    'd-89828208bf9d d-9029b1375112 d-cc581599278c d-30a64784f0ce d-b117bb69c460 d-49ea23b41537 d-a77ad02bbd47 d-1214d623b9bb ' +
    'd-64863d596511 d-20402d9198ae d-ce18d3bde791 d-f3b47d891cab d-3ce041b83c16 d-f155c1b44954 d-5f0b95c7e401 d-cb70a9fb8d50 ' +
    'd-16c0020d2a22 d-b9958a206758 d-09a15bc9996f d-56943b8a6bc5 d-853b5cd84c25 d-dae6f096744e d-4a4b7e15678d d-b938cd0ddfd7 ' +
    'd-369be6955a00 d-835c711e26e1 d-bdef0214b73c d-cf94f260855d d-3e17cef323d6 d-f45303472f78 d-9965c6f35f78 d-78febc75198c',
  'Sewer manhole': 
    'd-dc6ae8658e06 d-3e598d8de376 d-6a9e1d602691 d-e87918edbc68 d-181b4daaa471 d-693bf94b0455 d-bfc604f06575 d-95df5420c8ac ' +
    'd-103d0be092cc d-34f1b58ce793 d-3f43aff2dec0 d-7e77dfb29e64 d-99550f10340b d-d7763162cfe8 d-e81468102c3f d-bfe5ae4ff31a ' +
    'd-f1372a66fec8 d-84f23d302e2f d-747cc46552e7 d-39cf0b7b04dd d-fc8ad4eaa2ad',
  'Sewer cleanout': 'd-007a1e8d8553 d-926e7c42befc',
  'Sewer valve': 'd-e4100056c5f7',
  'Sewer service lateral': 'd-ed2a5af5011e d-4010ec6591ca d-01ad6c1473b5 d-644a7048b7ab',
  'Sewer lift station': 'd-51c742925cac d-f457de774124 d-0c84af1f06e2 d-f08e8be6af8b d-3674f870a088 d-11a578152eac d-a68ff4ea15f8',
  'Sewer structure': 'd-9d01e95d7567 d-15cb572c351d d-9e210e0d4843 d-e2bebd5e0c4b',
  'Storm sewer': 
    'd-af0185a423a7 d-7fee55d936dd d-2295f6698303 d-a6edb62122ac d-a8c131dba975 d-34d5452fac90 d-6fbe794adc01 d-6a55fb27e756 d-b4d1d7738f43 ' +
    'd-6d7ca0f5b701 d-eb8eac329d05 d-2d0da6565542 d-6e7f7d3f8529 d-fb7efd78df2f d-7da3fea0ff30 d-a4058884de08 d-82a2b6c00292 ' +
    'd-34224c8e15d1 d-3ac053f9e9bb d-75e752aacec3 d-352d26998394 d-d7c51253ecbf d-c7975e3ba6e5 d-a70adc176a9f d-a7a1da6bc401 ' +
    'd-a8d1ddaa34ef d-70f3e2e5f8ac d-df4982601edc d-82bc159b55eb d-9d4f1220aef8 d-2e179dec768e d-7014bb2fbfd6 d-60524e38ca8f ' +
    'd-79f5eae184f6 d-bd7361140293 d-b90842c951e4',
  'Storm manhole': 'd-ffbd858abbd5 d-88e41fcc3a5c d-6e119a953936 d-4606ed68b533',
  'Storm outfall': 
    'd-60b3f122772e d-c222da77ef2d d-c937cd9c3007 d-e1fef9d1f5c4 d-d40f0b64d8d0 d-a6ee8d6c8622 d-639e4144bfbe d-aa9ec3a5f365 ' +
    'd-6018efe711a2 d-83f8d4b57bf1 d-d1a163f4dce3 d-9cb8607cf1fd d-c7a7c31922e1',
  'Open drainage channel': 'd-b50b7b2b125d',
  'Electric line': 'd-a6e17367e16a d-fc08c2dbf2aa',
  'Gas main': 'd-47be8d5ce334',
  'Oil and gas pipeline': 'd-4a6dce649e2f',
  'Salt water disposal line': 'd-a411b9c16731',
  'Electric handhole or pull box': 'd-5b5d9b603354',
  'Storm inlet': 'd-d082e103a734 d-7c30843c404b d-09ed2582d3bb',
  'Street light': 'd-1e7cb5746b94 d-f43146dfcc3d',
  'Underground electric line': 'd-b8c7002f61cb',
  'Handhole or pull box': 'd-bcd4f996df72',
  'Manhole (utility not stated)': 'd-d8c6ce0ed775 d-33872b41451f',
  'Septic system line': 'd-b744c931d2e1 d-449a035309fc',
  'Fiber route': 'd-71903a1b8eca d-856a69bdd79f',
};
const LAYERS: Record<string, string> = { 'Septic system line': 'sewer', 'Septic tank': 'sewer', 'Septic system (property record)': 'sewer', 'Open drainage channel': 'storm', Culvert: 'storm', 'Reclaimed (non-potable) water main': 'water', 'Fire hydrant': 'water', 'Oil and gas pipeline': 'pipeline', 'Salt water disposal line': 'pipeline', 'Street light': 'pole', 'Utility pole': 'pole', 'Fiber route': 'telecom', 'Fiber handhole or pull box': 'handhole', 'Underground electric line': 'electric', 'Overhead electric line': 'electric', 'Manhole (utility not stated)': 'utility' };
/** The map layer a label belongs to: "Water valve" says it itself. */
export const layerOf = (noun: string): string => LAYERS[noun] ?? noun.split(' ')[0].toLowerCase();

/** Records left once the layer's condition (layerFilter.ts) takes out what belongs to another layer. */
export const COUNTED: Record<string, number> = {
  'd-7e3ab147a474': 5608, // Oneida County NY: pipes, not ditches
  'd-33a4bf8f4a97': 124940, // Baltimore County MD: pipes, not virtual lines
  'd-78084c66ef17': 6103, // Springville UT: storm drains, not irrigation
  'd-b4d1d7738f43': 28611, // Fremont CA: storm drains, not the creeks and channels of the same table
  'd-c68aa25a311f': 6599, // Left Hand Water District CO: without abandoned mains
  'd-90339924e14d': 13454, // Colorado DOT: conduit in service
  'd-72d09b4fe3f7': 182, // Oneida County NY: pipes, not the ditches of the same table
  'd-c5f6aa055c8d': 7984, // Baltimore steam: pipes of a table made from drawings
  'd-898b3c08f30b': 3187, // Orem fiber: pipes of a table made from drawings
  'd-d9d6400302b7': 769, // Hemet CA: pipes of a table made from drawings
  'd-d3931f9a4852': 57, // Tontitown AR: pipes of a table made from drawings
  'd-7b510177a424': 203, // Orange TX: pipes of a table made from drawings
  'd-8f0b3ab24627': 1256, // St. Augustine FL: pipes of a table made from drawings
  'd-5e76984b5b66': 10381, // Battle Ground WA: pipes of a table made from drawings
  'd-2a27060feedf': 8921, // Battle Ground WA: pipes of a table made from drawings
  'd-d4f0f5584835': 21154, // Santa Rosa County FL: pipes of a table made from drawings
  'd-7931ce720e59': 12998, // Santa Rosa County FL: pipes of a table made from drawings
  'd-8fb7cef5178b': 1308, // Lafayette: pipes of a table made from drawings
  'd-c3c4018b5d18': 1885, // Lafayette: pipes of a table made from drawings
  'd-d4560aa43078': 1847, // Port of Beaumont TX: pipes of a table made from drawings
  'd-7e4341394d4c': 1508, // Port of Beaumont TX: pipes of a table made from drawings
  'd-803ada77b6ea': 34, // Beaumont CA: pipes of a table made from drawings
  'd-264cd00b1d68': 696, // Adel GA: pipes of a table made from drawings
  'd-1863aec6d38e': 75046, // San Diego region: parcels on septic of a table shared with parcels on sewer
  'd-7d4609671281': 1862, // Montpelier, Vermont: its sewers only
  'd-a8c9baf76e6e': 83, // Lower Moreland, Pennsylvania
  'd-c3f44c9e5527': 30504, // Ventura County without the cities listed on their own
  'd-729060c8614e': 34480, // Ventura County without Camarillo and Simi Valley
  'd-4c9293aea63e': 29696, // the same for hydrants
  'd-5b0c8b01a300': 34197, // Vancouver, Washington
  'd-f24728d49f18': 15687, // Vancouver, Washington
  'd-4c17e4981306': 2315, // Deschutes County without Bend and Redmond
  'd-922badb04e80': 4599, // Windsor, Colorado: mains and interceptors of a table shared with laterals
  'd-c1596139d2a0': 7010, // its laterals
  'd-b555ca45c1c4': 28041, // Windsor: distribution and transmission mains of a table shared with service lines
  'd-337a2f2abbde': 14961, // its service lines
  'd-6f95c0967198': 577, // force mains and pressure sewers
  'd-2e2f0be7cd1b': 18, // pressure service lines of the same table
  'd-dde4551829aa': 909, // Washington County, Oregon: pipes of a table shared with ditches
  'd-b0b3b015ae66': 1254, // its roadside ditches
  'd-5ffdd381c247': 171, // Kent County, Delaware: its public sewer map leaves out some of what its employee map shows
  'd-12f63c41bb01': 1170,
  'd-9185532a836b': 429,
  'd-7ef5b916c988': 11287,
  'd-5a9b228fafcc': 29173,
  'd-825837863c6e': 11348,
  'd-286ec16049f3': 29387,
  'd-dc6ae8658e06': 19380, // Peoria, Arizona: manholes of a table shared with cleanouts
  'd-208097110b8f': 46445, // Beaufort County, South Carolina: pipes of a table shared with ditches and creek banks
  'd-9d61da2fe7a8': 7059, // Summerville, South Carolina: the same
  'd-b50b7b2b125d': 144562, // Houston: open channels; the pipes of this table are shown live from the city’s own source
  'd-9dcc90b518b4': 2528, // Maryland survey drawings: pipes, not the outlines of inlets and manholes
  'd-350b431e1df3': 32, // Montgomery County MD: the center line of each pipe, not its two edges, hatching and labels
  'd-ebe253d360cf': 2128, // Cedar City UT: storm drains, not the creeks and irrigation ditches of the same table
  'd-c700c3a5673f': 201, // Port of Vancouver WA: sewers, not storm drains and object lines
  'd-cc57a580c461': 1783, // Austin TX: sewers in service
  'd-af0185a423a7': 1366, // Santa Barbara County CA: pipes, not the ditches and channels of the same table
  'd-ea314cefbe3a': 688, // Aberdeen NC: water lines, not the map boundary
  'd-60098c450a50': 793, // Irrigon OR: cleanouts, not septic tanks and drawing text
  'd-b744c931d2e1': 49299, // Sheboygan County WI: septic systems, not the driveways, buildings and lot lines around them
  'd-168d54a8409c': 51703, // Tri-County fiber PA: built lines
  'd-86e038908aa1': 2975, // Delaware County PA: sewers, not the flow arrows and manhole symbols
  'd-5e8c989aae26': 57, // Fayette County OH: water lines, not the road right of way
  'd-6f1789da7cb5': 11820, // Peoria AZ: hydrants, not the valves, caps, meters and other fittings of the same table
  'd-bf28d9b1515b': 1648, // Shelton WA: sewers, not the arrows and manhole symbols
  'd-586a64838cb1': 911, // Tamalpais CA: sewers, not manhole symbols and abandoned pipes
  'd-6dd5f1ff89ad': 526, // Hampton Bays NY: built water mains
};

/** Listed from an agency's trial or employee server: the same service and layer numbers at its public address. */
export const MOVED: Record<string, string> = {
  'd-fb294effac18': 'https://services6.arcgis.com/iBFmWI3dYPQqS1KF/arcgis/rest/services/Water_Mains_-_Public_View/FeatureServer/0',
  'd-e8e9c20b0253': 'https://dcgis.org/server/rest/services/Sewer/Sewer_Network_Public/MapServer/1',
  'd-00c7cf5724d7': 'https://mapitwest.fortworthtexas.gov/ags/rest/services/SW/SW_Assets/MapServer/3',
  'd-6954110d1435': 'https://mapitwest.fortworthtexas.gov/ags/rest/services/SW/SW_Assets/MapServer/5',
  'd-d5babe702b44': 'https://mapitwest.fortworthtexas.gov/ags/rest/services/SW/SW_Assets/MapServer/7',
  'd-53f90cf5ffed': 'https://mapitwest.fortworthtexas.gov/ags/rest/services/SW/SW_Assets/MapServer/8',
  'd-35778f602c32': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/17',
  'd-edc3d8afe4cc': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/18',
  'd-281ab4360236': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/19',
  'd-95e1126a082a': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/20',
  'd-824b3b698105': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/21',
  'd-962bbf9466d5': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/23',
  'd-2b5fc00d53a3': 'https://geo.sanjoseca.gov/server/rest/services/DPW/DPW_StormwaterService/MapServer/24',
  'd-5ffdd381c247': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/0',
  'd-12f63c41bb01': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/2',
  'd-9185532a836b': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/3',
  'd-7ef5b916c988': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/4',
  'd-5a9b228fafcc': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/5',
  'd-825837863c6e': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/8',
  'd-286ec16049f3': 'https://gis.kentcountyde.gov/server/rest/services/PublicWorks/Sewer/FeatureServer/9',
  'd-9997e998d949': 'https://geo.sanjoseca.gov/server/rest/services/DOT/DOT_SanitaryStormSewer/MapServer/5',
  'd-8b6b7c293148': 'https://geo.sanjoseca.gov/server/rest/services/DOT/DOT_SanitaryStormSewer/MapServer/12',
};

/** Terms the rule about internal data misreads: read in full, they keep other things inside (a map, a report, a login) and not these records. */
export const TERMS_READ: string = 
    'd-10cfae490f05 d-2c485bba18c6 d-31ab28fa6866 d-3ff336e032b5 d-5233248988f4 d-c17c2976a12f d-073cc3d2fc96 d-1990542064c9 ' +
    'd-20fbf48567a1 d-2539f69dd508 d-2624e7ff5163 d-3470b668fa33 d-51a79545f2ab d-57b101fb1077 d-967a5e60ee42 d-a2d86103d0d6 ' +
    'd-a467266b067f d-ab7f38361d6c d-cf7d6fc796f8 d-d0be0f383a2a d-d8c5addd815e d-dbed720192c1 d-f2b559e470c0 d-f6ffbc8e8400 ' +
    'd-f97eb76efce7 d-e6e088827014 d-e82145fe18a9 d-f6a6c43f0e9b d-f6e9aa829f8c';

/** Pairs that look like one set of records and are not ("one|other"): their records were compared and differ, or the publisher splits one table and each is asked for its own part. */
export const DIFFERENT: string = 
    'd-0116931ae549|d-1e6e0dad5ae4 d-028c1ed43051|d-36d20437b8ca d-03f8044604d5|d-9ed2ab17be4e d-04837527cf68|d-605b5847c10d ' +
    'd-0687bf50e25b|d-d7b369f8dc5c d-0bbe48f5ed59|d-8c6c797b2219 d-0cf48800a9ab|d-e2ea39c2af1d d-0d339f4ecb14|d-0315cba42275 ' +
    'd-0e7382f2d6cd|d-16380826cebf d-13fd405179ba|d-740622fca960 d-1418acd20535|d-3e409c2e2be4 d-15722d01c59e|d-c450fd46050f ' +
    'd-18187ec27193|d-1ff5aeb2bcb5 d-18bba655d605|d-06a368cfaf88 d-18cc03fb6397|d-467cafe0927c d-1c5c2fe8ba9d|d-fa364c61d35d ' +
    'd-24c2c0b66010|d-44895f47fa97 d-24c2c0b66010|d-749b1318d3b7 d-26597730fa89|d-9570e79f04ff d-2d053f0a407a|d-738b007c3056 ' +
    'd-2fd569dac724|d-136864397614 d-308f7923c67c|d-3824a6a4442f d-32124f51987a|d-7d909473b675 d-385832040a37|d-b9a9dd91c299 ' +
    'd-3b3586dc395c|d-13146ec9131c d-3dcc974999b5|d-d67942d5e345 d-3e19f57cbabf|d-99bbb8395238 d-3f8949f9d77a|d-a614674e4454 ' +
    'd-405a21adf34a|d-29e5f2bcb5b1 d-412b790ae49f|d-3f2a015345a9 d-412b790ae49f|d-7fe7b87b5b63 d-43eb8d373436|d-2164ff728381 ' +
    'd-44895f47fa97|d-749b1318d3b7 d-45087a597772|d-0792f1902747 d-476da4bdea82|d-5ba9e944182e d-49e2ef63cdac|d-33f5dc4371c7 ' +
    'd-4c4fe90580ca|d-8be25faeeefe d-4e6e5f367380|d-59fca676d93f d-4ee7aee8cca4|d-f36ea6a487d1 d-4fd89934a4b5|d-5acb80d6a4dd ' +
    'd-50b2bd41ada2|d-6521ee1f87cc d-518202c38d5b|d-61ac260b5660 d-578f7047851f|d-cc4566a44af5 d-5a913e25c287|d-ba5a84dc8f85 ' +
    'd-5f47f5823581|d-b39bbdaa2571 d-601a8e57ec33|d-55d025f16e24 d-61ab590af886|d-67d9a55eee86 d-651534757a35|d-d2ffb19df08c ' +
    'd-66041403abfd|d-72b1e26c4321 d-66e05357b658|d-37f1a904dec2 d-670d94382d0c|d-e57f8c3f58f8 d-6afe937f3738|d-151efa723556 ' +
    'd-6ea002e25b2f|d-1984b5fc1c48 d-724cf37fbd00|d-d3f1add2e2e1 d-727606d6c926|d-90768a27e61d d-72df053924b6|d-a4b00ff132b8 ' +
    'd-739e90cf6a9b|d-0a510950a255 d-73a6c390835e|d-97405cd7bdb7 d-73d3c6c1c4df|d-d06243b27b8a d-73ff653fc830|d-0510dbecce47 ' +
    'd-741ef8a5c93e|d-26f0a1207473 d-751a5a0aa207|d-ec5e004a7631 d-7673a023743d|d-ce38a32f8fd9 d-77b8e5ca6b60|d-0ef5c73d94a3 ' +
    'd-7fe7b87b5b63|d-3f2a015345a9 d-811d99c30b1a|d-33bc1ca9e9b2 d-847611a94f82|d-79425a15de6b d-84ac28ba4008|d-9778920bf632 ' +
    'd-8515ef53af00|d-d7980b896ee7 d-8b35e1970557|d-4be5a133cbb8 d-8b41e6bca927|d-8661e026985c d-9432888eb52f|d-06603f085208 ' +
    'd-97d5c35a55fc|d-21223099f9bb d-98820e16d4e4|d-8c63019c8072 d-9a176eadf19c|d-3649bc2bff1e d-9ae9f9b0a57e|d-402e0c6b766f ' +
    'd-9b44b4ca5730|d-9b41045fe7f7 d-9bbede4ad6f3|d-2befb3f0af46 d-9eb3907ee5b6|d-b418a64b1254 d-a09efec2e3b9|d-ca05260ff6c4 ' +
    'd-a15ef4a43284|d-fa60a28e8123 d-a1d8a9ee7355|d-dcd8369aa9b7 d-a2b2fd638ead|d-27ec0b502831 d-a336604f837a|d-37bf4a8b8d86 ' +
    'd-a4c27cf1f606|d-4aa2a3e79f78 d-a5e8e68b9a0b|d-ddb4a4a9f78d d-ab017ddce9fd|d-836c256991f0 d-aeb2b7bda2cc|d-f612027f9f61 ' +
    'd-af5555a1fce1|d-514fc6fe2fa5 d-afb6bf7965bb|d-903000fbcf85 d-b27e354d96d1|d-5314491ddf3b d-b45a72f3d675|d-df2087520af0 ' +
    'd-b835c56dc07c|d-a681f50dce2e d-b9c46a9844ca|d-78aeda643c21 d-bb99e7906caa|d-f91a59ec2a10 d-c2425cacaf0f|d-a04e73921b10 ' +
    'd-c3dc78d1a93b|d-11e1d3202539 d-ca7a480a251b|d-f1841abc805d d-cdc121fc0800|d-36b86ba3fd46 d-ce71dfb7e696|d-70f58e34af01 ' +
    'd-d22fa3a4f218|d-4922c75c6cd6 d-d34e035ebb53|d-c93d8de75e69 d-df2ec67b01fe|d-a0d725bd7142 d-e3b39ef319d5|d-47fe7020954f ' +
    'd-ef7700bafd41|d-23295ac9a066 d-f076865ec520|d-53280129e96a d-f27f53200f41|d-fcd2f43aa96c d-f5a56d72e5b2|d-4bcbfd6e00da ' +
    'd-f7159ad9787f|d-2365f7e018c9 d-fa6b2dafd4a7|d-e147bda1d63c d-fc6a9f9e326d|d-274197422e7f d-fc7c06af6ec5|d-558ea88742ca ' +
    'd-a0a9badb9e5c|d-485cd9385186 d-f5e470ce11a1|d-f8d698a5e479 d-d017c4f4e9ea|d-6885595a7d43 d-e03cec698058|d-6e96f15ff304 ' +
    'd-57881678f1a8|d-7d9d872b5c6d d-d707a337da4b|d-385c92de81e2 d-cdf07e68c7cc|d-7514bfa3e8c8 d-f21befec1727|d-8f14a86c844a ' +
    'd-17223b867721|d-996c719cade1 d-355b233c74f1|d-803539188cd1 d-8b3134a766bf|d-10a8bbaf102f d-1b034a33bab9|d-ad0310cdd94a';
/** The same, of publishers whose servers did not answer (Newport Beach, Wenatchee, Manatee County): compare them when they do. */
export const NOT_COMPARED: string = 
    'd-1a9c79cd16fe|d-3dca2d669c71 d-b17ce96dacf1|d-d166bbec98de d-b91c8e587d68|d-fac55976eb27 d-c149dd762430|d-f4b793651db3 ' +
    'd-f1b087fd7b80|d-0ef51399a567 d-896c1214e400|d-c034185157b7';
