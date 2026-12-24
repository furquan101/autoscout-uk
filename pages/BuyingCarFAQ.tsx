import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Minus } from 'lucide-react';
import SEOMeta from '../components/SEOMeta';
import BrandLogo from '../components/BrandLogo';

interface FAQItem {
  question: string;
  answer: string;
}

export const faqData: FAQItem[] = [
  {
    question: "Should I buy a new or used car?",
    answer: "Honestly, used. A new car drops 40% in value in its first year alone. That's someone else's problem when you buy used. A 2-3 year old approved used car with low mileage gets you the same kit at a fraction of the price. I'd only go new if you want a very specific spec or you're planning to keep it for 10+ years."
  },
  {
    question: "What's a good mileage for a used car?",
    answer: "UK average is about 7,000 miles a year, so a 5-year-old car around 35,000 miles is perfectly normal. Low mileage isn't always a good sign though. Cars that only do short city trips can actually be harder on the engine than motorway miles. In my experience, full service history matters far more than mileage."
  },
  {
    question: "Do I need to pay a deposit when buying?",
    answer: "Dealers will usually ask for £100–£500 to hold the car while you sort finance or payment. That's fine, and it's refundable if something falls through on their end. What I'd never do is hand over a large deposit to a private seller before you've done all your checks. Wait until you're ready to complete."
  },
  {
    question: "What documents should the seller provide?",
    answer: "You need the V5C logbook. Full stop. Check the VIN on the V5C matches the car, and that the seller's details match their ID. Beyond that: service history, MOT certificates, owner's manual, and ideally two sets of keys. A missing V5C is a massive red flag. Walk away."
  },
  {
    question: "Should I get a vehicle history check?",
    answer: "Always. For about £20 through HPI, Experian, or the RAC you'll find out if the car is stolen, written off, has outstanding finance, or has clocked mileage. Roughly 1 in 3 used cars has a hidden issue. Dealers should hand this over for free, but I'd verify it myself regardless."
  },
  {
    question: "What's the best way to pay for a car?",
    answer: "Under £10k: save up and pay cash, it's that simple. £10k–£25k: a personal loan from your bank at 3–7% APR usually beats dealer finance. Over £25k: PCP makes sense if you swap cars every 3–4 years, HP if you want to own it outright. Don't put a big purchase on a credit card, the fees will sting."
  },
  {
    question: "Can I negotiate the price at a dealer?",
    answer: "Yes, and you absolutely should. Dealers expect it. I've regularly knocked 5–10% off asking prices just by being polite but prepared. Do your research on Auto Trader first so you know what comparable cars are going for. End of month or end of quarter is when dealers are most motivated to move cars, so use that to your advantage."
  },
  {
    question: "What warranty should I expect?",
    answer: "New cars typically get 3–7 years manufacturer warranty. Approved used from franchised dealers usually comes with 12 months. Independent dealers are legally required to give you at least 3–6 months on cars over £500. Private sales are sold as seen, with no warranty whatsoever. Always read what's actually covered; some warranties quietly exclude clutch, electrics, and exhaust."
  },
  {
    question: "Should I buy from a dealer or private seller?",
    answer: "Dealers cost more, typically 10–15% more, but you get proper protection under the Consumer Rights Act 2015, a warranty, and somewhere to go if something goes wrong. Private is cheaper but you're on your own once you drive away. For cars under £3,000 a private sale can be decent value if you know what you're looking at. Above £10k, I'd stick with a dealer."
  },
  {
    question: "What's the most important thing to check on a test drive?",
    answer: "Listen and feel for anything that seems off: squeaky brakes, rough gear changes, steering pulling to one side, warning lights, odd engine noises. Drive it on a mix of roads. Test the air con (costs £500–£1,000 to fix if it's dead). Check all the electrics. Mostly though, trust your gut. If something feels wrong, it probably is."
  },
  {
    question: "When is the best time of year to buy a used car?",
    answer: "December and January are good, as dealers want to clear stock before year-end and are more willing to deal. September and October can also work once the new plates drop and dealers are taking in trade-ins. Avoid buying in March or September when new plates launch and used prices creep up, and steer clear of summer when demand peaks."
  },
  {
    question: "Should I buy a petrol or diesel car?",
    answer: "Petrol if you do under 12,000 miles a year: cheaper to buy, cheaper to service, simpler. Diesel makes sense at 15,000+ miles a year or regular motorway runs, where you'll notice the fuel savings. If you mostly do short city trips, really avoid diesel. The DPF will block up and you're looking at an expensive repair."
  },
  {
    question: "Do I need to tax and insure before I drive away?",
    answer: "Yes, both, before you move the car. Sort tax on gov.uk/vehicle-tax using the V5C reference number. Get at least third-party insurance in place before pickup: driving without it is 6 penalty points and a £300+ fine. Most dealers will give you a few minutes to sort this while they prep the paperwork."
  },
  {
    question: "What checks should I do before paying?",
    answer: "Run the free MOT history check at gov.uk/check-mot-history to spot mileage discrepancies. Get a paid vehicle history check for stolen or written-off status. Verify the VIN plate matches the V5C. Test drive for at least 20 minutes on real roads. Check every electric works: windows, mirrors, lights, air con. Look under the wheel arches and sills for rust. And make sure the service history actually matches the car's condition."
  }
];

const BuyingCarFAQ: React.FC = () => {
  const navigate = useNavigate();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggleAccordion = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqData.map(item => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://autoscout.fyi' },
      { '@type': 'ListItem', position: 2, name: 'Used Car Buying FAQ', item: 'https://autoscout.fyi/faq' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Used Car Buying FAQ UK: 13 Expert Answers | AutoScout"
        description="Expert answers to the most common used car buying questions in the UK, covering mileage, payments, history checks, warranties, negotiation, and what to inspect."
        canonical="https://autoscout.fyi/faq"
        schema={[faqSchema, breadcrumbSchema]}
      />
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-4">
          <BrandLogo size="lg" onClick={() => navigate('/')} />
        </div>
      </div>

      {/* Hero Section */}
      <div className="bg-gradient-to-br from-yellow-100 to-yellow-50 py-16">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6 transition-colors"
          >
            <ArrowLeft size={20} />
            <span className="font-medium">Back to home</span>
          </button>

          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Buying a Car FAQs
          </h1>
          <p className="text-xl text-gray-700 max-w-3xl">
            Straight answers to the questions everyone asks when buying a used car in the UK. No fluff.
          </p>
        </div>
      </div>

      {/* FAQ Accordions */}
      <div className="max-w-[900px] mx-auto px-4 lg:px-6 py-12">
        <div className="space-y-3">
          {faqData.map((faq, index) => (
            <div
              key={index}
              className="bg-white rounded-lg border border-gray-200 overflow-hidden transition-all hover:shadow-md"
            >
              <button
                onClick={() => toggleAccordion(index)}
                className="w-full px-6 py-5 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
              >
                <span className="text-lg font-semibold text-gray-900 pr-4">
                  {faq.question}
                </span>
                <div className="shrink-0 w-8 h-8 rounded-full bg-gray-900 flex items-center justify-center">
                  {openIndex === index ? (
                    <Minus size={18} className="text-white" />
                  ) : (
                    <Plus size={18} className="text-white" />
                  )}
                </div>
              </button>

              <div
                className={`overflow-hidden transition-all duration-300 ${
                  openIndex === index ? 'max-h-[1000px]' : 'max-h-0'
                }`}
              >
                <div className="px-6 pb-5">
                  <p className="text-gray-700 leading-relaxed">
                    {faq.answer}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Additional Help Section */}
        <div className="mt-12 bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h3 className="text-xl font-bold text-gray-900 mb-3">Still have questions?</h3>
          <p className="text-gray-700 mb-4">
            Have a look at our detailed car buying guides: paperwork, mileage, what to inspect before you hand over any money.
          </p>
          <button
            onClick={() => navigate('/')}
            className="bg-[#1c3c95] text-white px-5 py-2.5 rounded-lg font-medium hover:bg-[#152f7a] transition-colors"
          >
            View All Guides
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="bg-white border-t border-gray-200 py-8 mt-12">
        <div className="max-w-[1280px] mx-auto px-6">
          <p className="text-sm text-gray-500 text-center">
            Information based on UK automotive industry data, Consumer Rights Act 2015, and Department for Transport statistics
          </p>
        </div>
      </div>
    </div>
  );
};

export default BuyingCarFAQ;
