// Label and part of the home of each model input. The labels are those of the web application.
const GROUPS = {
  size: {
    GrLivArea: "Above-grade living area", "1stFlrSF": "First-floor area", "2ndFlrSF": "Second-floor area",
    LowQualFinSF: "Low-quality finished area", TotalSF: "Total square footage", AllFloorsSF: "Above-ground floor area",
    Has2ndFloor: "Has second floor", TotRmsAbvGrd: "Rooms above ground", BedroomAbvGr: "Bedrooms", KitchenAbvGr: "Kitchens",
    BldgType: "Building type", HouseStyle: "House style", MSSubClass: "Building class",
  },
  both: { QualArea: "Quality-weighted living area", QualTotalSF: "Quality-weighted total area" },
  quality: {
    OverallQual: "Overall quality", OverallCond: "Overall condition", ExterQual: "Exterior quality", ExterCond: "Exterior condition",
    KitchenQual: "Kitchen quality", HeatingQC: "Heating quality", Functional: "Home functionality", MasVnrArea: "Masonry veneer area",
    MasVnrType: "Masonry veneer type", Exterior1st: "Primary exterior material", Exterior2nd: "Secondary exterior material",
    RoofStyle: "Roof style", RoofMatl: "Roof material", Heating: "Heating type", CentralAir: "Central air", Electrical: "Electrical system",
  },
  age: {
    HouseAge: "House age", RemodAge: "Remodel age", YearBuilt: "Year built", YearRemodAdd: "Year remodeled",
    IsRemodeled: "Was remodeled", IsNewHouse: "New at sale",
  },
  location: {
    Neighborhood: "Neighborhood", NeighborhoodPriceLog: "Typical price of the neighborhood", MSZoning: "Zoning", LotArea: "Lot area",
    LotFrontage: "Street frontage", LotShape: "Lot shape", LotConfig: "Lot configuration", LandContour: "Land contour", LandSlope: "Land slope",
    Street: "Street access", Alley: "Alley access", Utilities: "Utilities", Condition1: "Primary nearby condition", Condition2: "Secondary nearby condition",
    PavedDrive: "Paved driveway",
  },
  basement: {
    TotalBsmtSF: "Total basement area", BsmtFinSF1: "Primary finished basement area", BsmtFinSF2: "Secondary finished basement area",
    BsmtUnfSF: "Unfinished basement area", BsmtQual: "Basement quality", BsmtCond: "Basement condition", BsmtExposure: "Basement exposure",
    BsmtFinType1: "Primary basement finish", BsmtFinType2: "Secondary basement finish", Foundation: "Foundation", HasBsmt: "Has basement",
  },
  bathrooms: {
    FullBath: "Full baths", HalfBath: "Half baths", BsmtFullBath: "Basement full baths", BsmtHalfBath: "Basement half baths", TotalBathrooms: "Total bathrooms",
  },
  garage: {
    GarageCars: "Garage car capacity", GarageArea: "Garage area", GarageAge: "Garage age", GarageYrBlt: "Garage year built", HasGarage: "Has garage",
    GarageQual: "Garage quality", GarageCond: "Garage condition", GarageFinish: "Garage finish", GarageType: "Garage type",
  },
  extras: {
    Fireplaces: "Fireplaces", FireplaceQu: "Fireplace quality", HasFireplace: "Has fireplace", WoodDeckSF: "Wood deck area", OpenPorchSF: "Open porch area",
    EnclosedPorch: "Enclosed porch area", "3SsnPorch": "Three-season porch area", ScreenPorch: "Screen porch area", TotalPorchSF: "Total porch area",
    PoolArea: "Pool area", PoolQC: "Pool quality", HasPool: "Has pool", Fence: "Fence quality", MiscFeature: "Miscellaneous feature", MiscVal: "Miscellaneous feature value",
  },
  sale: { SaleType: "Sale type", SaleCondition: "Sale condition", MoSold: "Month sold", YrSold: "Year sold" },
};

const INPUTS = Object.fromEntries(Object.entries(GROUPS).flatMap(([group, inputs]) =>
  Object.entries(inputs).map(([name, label]) => [name, { group, label }])));

/** Label and group of a field, or of one of the columns that encode it, such as `Foundation_PConc`. */
export function describe(name) {
  return INPUTS[name] ?? INPUTS[name.slice(0, name.indexOf("_"))];
}
