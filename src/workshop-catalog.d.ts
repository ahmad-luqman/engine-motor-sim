declare module "virtual:workshop-catalog" {
  const benches: import("./sim/workshop/types").BenchSummary[];
  export default benches;
}
