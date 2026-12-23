/* Excel / PDF exports, loaded on demand.
 *
 * The export code and the libraries behind it (exceljs, jspdf — over 1 MB together) are
 * downloaded the first time someone actually exports, instead of with the first page.
 * Pages import the export functions from here; each call resolves once the file is saved. */
const excel = () => import('./exportExcel');
const pdf = () => import('./exportPdf');
const districtWise = () => import('./exportDistrictWise');
const lazy = (load, name) => async (...args) => (await load())[name](...args);

export const exportPetitionsToExcel = lazy(excel, 'exportPetitionsToExcel');
export const exportPetitionsDepartmentWise = lazy(excel, 'exportPetitionsDepartmentWise');
export const exportOfficersToExcel = lazy(excel, 'exportOfficersToExcel');
export const exportDistrictProposalsStatisticsExcel = lazy(excel, 'exportDistrictProposalsStatisticsExcel');
export const exportDistrictRespondentsStatisticsExcel = lazy(excel, 'exportDistrictRespondentsStatisticsExcel');
export const exportTabularReportExcel = lazy(excel, 'exportTabularReportExcel');
export const exportCourtCasesToExcel = lazy(excel, 'exportCourtCasesToExcel');
export const exportDistrictWiseWorkbook = lazy(districtWise, 'exportDistrictWiseWorkbook');

export const exportPetitionToPdf = lazy(pdf, 'exportPetitionToPdf');
export const exportOfficerProfileToPdf = lazy(pdf, 'exportOfficerProfileToPdf');
export const exportCourtCaseToPdf = lazy(pdf, 'exportCourtCaseToPdf');
