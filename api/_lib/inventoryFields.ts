// Published ArcGIS object ID fields for water service inventories. Only this field and geometry
// are needed. Index by the server-calculated layer ID so renaming a layer cannot bypass the limit.
const fields = new Map<string, string>();
for (const id of [
  'd-0b984405d47e', 'd-192bf88bd288', 'd-5e17c57ef50a', 'd-781433dc2182',
]) fields.set(id, 'FID');
for (const id of [
  'd-01135a2c19a9', 'd-02a7a408efd3', 'd-03d463f00c92', 'd-0428db4ddf67', 'd-0469fc353e56', 'd-05fd21108140',
  'd-061721c63104', 'd-071de1c6526c', 'd-07a097712718', 'd-07dd4a1b181e', 'd-07fa0849fd51', 'd-08f1ef047676',
  'd-0973c56f6456', 'd-09da268b781c', 'd-0a484632712b', 'd-0ae42018666b', 'd-0b2a06c45af0', 'd-0bb3a775826c',
  'd-0bb7c814f8be', 'd-0c441c94a6c6', 'd-0c5dbd3a1021', 'd-0e7382f2d6cd', 'd-0f196dd7c88a', 'd-0f338f1605d8',
  'd-0fa6ac4ed813', 'd-12e837ea0876', 'd-165acfda59a6', 'd-16f9e29fe895', 'd-1711a62f762f', 'd-183d27a997df',
  'd-185aa981d6b4', 'd-194af67cd8e6', 'd-1ae1a786e789', 'd-1bf49a03e014', 'd-20458ff2b293', 'd-212d39b66a0b',
  'd-220f10643807', 'd-223742719849', 'd-230d1ddd7dca', 'd-2449fcd55211', 'd-260f4aa434b9', 'd-29e8e60f0b8a',
  'd-29f24a3bda0e', 'd-2ac9bde4593a', 'd-2c98409e414d', 'd-2dfbc74f7bd2', 'd-2e3a3e67e3c0', 'd-304090756420',
  'd-313d9a7c19fa', 'd-31cdbb687c59', 'd-31d3971f5910', 'd-31e26884645a', 'd-32e79c0698db', 'd-333c73a0bca1',
  'd-341369b7a103', 'd-3497454e4503', 'd-3498014de5c9', 'd-34ab91e513f4', 'd-34efe057f9bc', 'd-3591c7849b93',
  'd-3689302f7cc1', 'd-37839a3ea912', 'd-37b4ba13358a', 'd-3a1b7c1c5aeb', 'd-3b33211d985a', 'd-3bbbca2feebc',
  'd-3bec51ad2eb2', 'd-3e8366945690', 'd-3e89962ee52f', 'd-415d6ecbd65b', 'd-42f5d23c2523', 'd-4563491f8818',
  'd-45c57ba08d32', 'd-45db34caa496', 'd-492862139fbc', 'd-494d481b9290', 'd-496839f9a6d5', 'd-4a13aa6c3e77',
  'd-4a92624deaac', 'd-4c3f664f23bc', 'd-4c7c298fff59', 'd-4cb81a9ff8c5', 'd-4d420ed3f8ff', 'd-4e8e81af0073',
  'd-4ff755f7c7c5', 'd-5020847852e2', 'd-504dda76bd76', 'd-50d86a6733ad', 'd-512a65eec80e', 'd-51f1798196fa',
  'd-54659f2f1c85', 'd-5504fb30359b', 'd-572d6893e5de', 'd-58b081f7b516', 'd-59f9bd584a81', 'd-5ab0f6d12625',
  'd-5b5faf247aee', 'd-5ba5fdff2e18', 'd-5bea9193b8e0', 'd-5c9f19d044f5', 'd-5d9b5ec42262', 'd-5e5bae23c5bc',
  'd-5ee364ca7dca', 'd-5fdb997deaf3', 'd-61278aa6f305', 'd-6259d7c33349', 'd-6341441749f6', 'd-63eec7ee29d2',
  'd-642d2218568c', 'd-6454e7875502', 'd-64ef3c875953', 'd-664376934afe', 'd-6732270bff7a', 'd-675d5118b37a',
  'd-697f726f333e', 'd-6ac57179531d', 'd-6bcb4b5e8b5d', 'd-6bdf4b464830', 'd-6bfba5462499', 'd-6cc9d5e1b00b',
  'd-6cd6b5cd5a5e', 'd-6cec933d58f6', 'd-6ed51918c0c5', 'd-720df6c64bb6', 'd-721ce23153da', 'd-724cf37fbd00',
  'd-727252563067', 'd-7411d7bef2bd', 'd-74997bcf8c99', 'd-765cd146b1cf', 'd-7681b6f3db6e', 'd-78b10ed4ef9c',
  'd-7a378e11d23a', 'd-7c563ac8ac8f', 'd-7f010c092c38', 'd-7fc0f4916ac1', 'd-80c65a7f392b', 'd-8245b17ad06b',
  'd-8353f963de94', 'd-83e1af9963e7', 'd-85a18ddf4007', 'd-86742acfb361', 'd-86a2e94dea70', 'd-872f1c03813b',
  'd-874edd0c86f9', 'd-875f58550625', 'd-876aac47c6b5', 'd-88036e66e6b9', 'd-881dcb963aaf', 'd-886d54c67051',
  'd-889daf179adf', 'd-8a22289e3000', 'd-8a49f8494357', 'd-8afedd97a552', 'd-8b4bb2d49707', 'd-8cc4141421dc',
  'd-8d0c041e3554', 'd-8df863d902e9', 'd-8e6c8540d9e1', 'd-8f9688adb47c', 'd-902910ccfbca', 'd-90cbb0716925',
  'd-912e9c5e0d2f', 'd-92137e6ed767', 'd-9214f2bf3aeb', 'd-921e9c33a75a', 'd-92cfbc885c2d', 'd-93865dce725a',
  'd-93d499d80387', 'd-94f8ab8dc967', 'd-95374995f3a0', 'd-95c2d15b931a', 'd-95effb9c1a86', 'd-96dacb9835b3',
  'd-9830d81990ba', 'd-994b24820a3b', 'd-9a839e95ad5e', 'd-9c68c9446a32', 'd-9ce5f2cfae85', 'd-9d9c488fb49e',
  'd-9df0a64a7a64', 'd-9e714be0fbe3', 'd-9ed90dddb49b', 'd-a159bce9a6b4', 'd-a1957542b0c1', 'd-a2483bf381d8',
  'd-a2ba842eafe6', 'd-a373c5d58b33', 'd-a4558651abe5', 'd-a4aef7db70b9', 'd-a501d2abb997', 'd-a59b7584a23c',
  'd-a5bdd3b07c7b', 'd-a5e1a3c565ad', 'd-a7341f81b5fc', 'd-a774da1dcc98', 'd-a7dee93814f5', 'd-a8634b1c0057',
  'd-a996508f053c', 'd-aa7537b4ffa6', 'd-aaf2d7511022', 'd-af9491fa4162', 'd-b0707701c2ee', 'd-b0a4ef5347a1',
  'd-b1f1d015af1e', 'd-b32b7bc173eb', 'd-b350f60d88a7', 'd-b3f49656f985', 'd-b4a5d58ddb44', 'd-b61992130b57',
  'd-b6b6320433c3', 'd-b73da7b80be5', 'd-b77b2068beef', 'd-b789fc3311f0', 'd-b99c5f9fd55e', 'd-bb81cbe45b7a',
  'd-bc8602d46be3', 'd-bca149c45a8b', 'd-bd60d39a87d7', 'd-bee89ed4dd29', 'd-c02e514903c3', 'd-c376a2148b07',
  'd-c4a68d7c30a9', 'd-c4b54f218731', 'd-c4cbf4d228db', 'd-c57c3fdeb70b', 'd-c6443ec83a68', 'd-c7c10996d042',
  'd-c816b17b0ede', 'd-c8ed92f572c5', 'd-c98e873cadaa', 'd-ca72a8cec3e1', 'd-cabb3143dac1', 'd-cbd91485d101',
  'd-cc5950291286', 'd-cde55949b75a', 'd-cdf31b751c8d', 'd-cf76a6575b23', 'd-cff46033924a', 'd-d02ebc6937aa',
  'd-d065a773e06a', 'd-d0d3ec57e3a6', 'd-d1834bf22025', 'd-d1bdd85f4736', 'd-d1e20b6bf468', 'd-d31c6ad715f4',
  'd-d367c8b920d2', 'd-d4c193ff7cef', 'd-d4c9a71130bd', 'd-d558c3f668c5', 'd-d5db7198c243', 'd-d6114fdd4105',
  'd-d62841b48d1f', 'd-d8276aeeafa8', 'd-d898bcb570aa', 'd-d8efc339dc86', 'd-d99fdd0c0fd7', 'd-da4ab5f8f2ea',
  'd-da6a3b104bcc', 'd-da79441f3645', 'd-db4f37a60dfb', 'd-db662c2bd29b', 'd-dd1bdfae34f0', 'd-ddb1568bede8',
  'd-de6aa41cd664', 'd-de8b1ad85748', 'd-def2c2875da5', 'd-df8f1e5a5d45', 'd-e0a02a61882d', 'd-e1b52092ea96',
  'd-e20b8b93586a', 'd-e51bd77d1c83', 'd-e5a361e708be', 'd-e5b10defe804', 'd-e5ddf578a343', 'd-e5ea3a8f2b81',
  'd-e610795fe13c', 'd-e63b7b94f339', 'd-e718fd3aaf7b', 'd-e9f065ce04f8', 'd-ea17aeb6c322', 'd-eb3de6f095a3',
  'd-ebebce16b591', 'd-eda9baa73cb1', 'd-f19146446b32', 'd-f1a78d102ed8', 'd-f1dd8a9dc4a5', 'd-f263bac6dee2',
  'd-f3672b45a0e9', 'd-f470275a3a70', 'd-f50dafd97926', 'd-f8769fb85760', 'd-f97324857bd5', 'd-fbc081e5dadf',
  'd-fca5036cf7df', 'd-fd74c928f301', 'd-fdafdb567542',
]) fields.set(id, 'OBJECTID');
for (const id of [
  'd-598f3ad7b374',
]) fields.set(id, 'OBJECTID1');
for (const id of [
  'd-70e1276ce454', 'd-8941ade43088', 'd-bafbb50f2389', 'd-d2e8093d1a5a', 'd-f75114f58b67',
]) fields.set(id, 'OBJECTID_1');
for (const id of [
  'd-0da1469d3dde', 'd-4261aad51b63', 'd-a05041d44093', 'd-ad22aa70f479', 'd-f8c07da4542c',
]) fields.set(id, 'ObjectID');
for (const id of [
  'd-0354cf917475', 'd-b48f0a581006',
]) fields.set(id, 'ObjectId');
for (const id of [
  'd-38b4a52e7d46', 'd-a5aad7a35961', 'd-af2d063b7f31', 'd-bfeb5db690a4',
]) fields.set(id, 'objectid');

export function inventoryFields(id: string): string[] | undefined {
  const oid = fields.get(id);
  return oid ? [oid] : undefined;
}
