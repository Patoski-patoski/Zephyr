import ArticlesGrid from "./components/ArticlesGrid";
import DocsCategories from "./components/DocsCategories";
import DocsHeader from "./components/DocsHeader";
import DocsSearch from "./components/DocsSearch";
import DocsStats from "./components/DocsStats";
import HelpBanner from "./components/HelpBanner";


export default function Docs () {
  return (
    <div className='bg-docsBg min-h-screen text-white font-inter px-6 py-10'>
      <div className='max-w-7xl mx-auto space-y-8'>
        <DocsHeader />

        <DocsSearch />

        <DocsCategories />

        <DocsStats />

        <ArticlesGrid />

        <HelpBanner />
      </div>
    </div>
  )
}
