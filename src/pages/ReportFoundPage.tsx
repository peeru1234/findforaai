import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Compass, Lock, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { ImageUploader } from '../components/ImageUploader';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { resolveLandmarkCoordinates } from '../config/campus';
import { DEMO_IMAGES } from '../data/demoData';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backendApi } from '../lib/api';
import type { ContactPreference, ItemCategory } from '../types';

const CATEGORIES: ItemCategory[] = [
  'Electronics',
  'Keys & Access',
  'Wallets & IDs',
  'Bags & Backpacks',
  'Audio & Wearables',
  'Academic & Books',
  'Personal Accessories',
  'Other',
];

export const ReportFoundPage: React.FC = () => {
  const { zones, createFoundReport, isSubmitting, isLiveBackend } = useAppData();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [brand, setBrand] = useState('');
  const [colour, setColour] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [eventDateTime, setEventDateTime] = useState('2026-12-10T10:15');
  const [zoneId, setZoneId] = useState(zones[1]?.id || 'zone-union');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() =>
    resolveLandmarkCoordinates(zones[1]?.id || 'zone-union')
  );
  const [locationDetail, setLocationDetail] = useState('');
  const [privateClues, setPrivateClues] = useState('');
  const [contactPreference, setContactPreference] =
    useState<ContactPreference>('security_desk_only');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const validate = () => {
    const next: Record<string, string> = {};
    if (itemName.trim().length < 2) next.itemName = 'Item name is required.';
    if (brand.trim().length < 1) next.brand = 'Brand or "Unknown" is required.';
    if (colour.trim().length < 2) next.colour = 'Observed colour is required.';
    if (description.trim().length < 12)
      next.description = 'Provide at least 12 characters of public-safe description.';
    if (!eventDateTime) next.eventDateTime = 'Found date and time are required.';
    if (locationDetail.trim().length < 3)
      next.locationDetail = 'Specify where the item was discovered.';
    if (privateClues.trim().length < 8)
      next.privateClues =
        'Private identifying clues are required (kept hidden from public search) to verify the real owner.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!validate()) return;

    const selectedZone = zones.find((z) => z.id === zoneId);
    const fullLocation = `${selectedZone?.name || 'Campus'} — ${locationDetail.trim()}`;

    try {
      const created = await createFoundReport({
        itemName: itemName.trim(),
        category,
        brand: brand.trim(),
        colour: colour.trim(),
        description: description.trim(),
        images: images.length > 0 ? images : [DEMO_IMAGES.walletFound],
        imageFiles,
        eventDateTime,
        locationName: fullLocation,
        zoneId,
        latitude: coords.lat,
        longitude: coords.lng,
        privateClues: privateClues.trim(),
        contactPreference,
        reporterId: user?.id || 'demo-user-finder-02',
        reporterName: user?.name || 'Marcus Chen',
      });

      showToast({
        title: 'Found Item Logged Securely',
        description: `Case ${created.caseCode} saved. Private clues are excluded from all public search results.`,
        variant: 'success',
      });
      navigate(`/items/${created.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit found report.';
      setSubmitError(msg);
      showToast({ title: 'Submission Failed', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <Compass className="h-6 w-6 text-violet-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Report Found Item
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Log a found item and lock secret verification clues that only the true owner would
              know.
            </p>
          </div>
          <DemoBadge label="Zero-Leakage Clue Vault" />
        </div>

        <div className="flex items-start gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-xs text-emerald-100">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-300 mt-0.5" />
          <div>
            <p className="font-semibold text-white">Privacy Guarantee</p>
            <p className="mt-0.5 text-emerald-100/80">
              Private identifying clues entered below are strictly stripped from public search
              results, item feeds, and public item detail pages.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Item Name *
              </label>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Leather Cardholder / Silver Headphones"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              {errors.itemName && <p className="mt-1 text-xs text-rose-400">{errors.itemName}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Brand *</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., Apple, Bellroy, Unknown"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              {errors.brand && <p className="mt-1 text-xs text-rose-400">{errors.brand}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Colour *</label>
              <input
                type="text"
                value={colour}
                onChange={(e) => setColour(e.target.value)}
                placeholder="e.g., Space Black, Ash Grey"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              {errors.colour && <p className="mt-1 text-xs text-rose-400">{errors.colour}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Public Description (Do NOT put secret verification details here) *
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="General appearance and where it has been secured (e.g., turned in to Security Desk)..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
            {errors.description && (
              <p className="mt-1 text-xs text-rose-400">{errors.description}</p>
            )}
          </div>

          <ImageUploader
            images={images}
            onChange={setImages}
            onFilesChange={setImageFiles}
            label="Upload Multiple Images (Avoid photographing ID numbers)"
          />

          {isLiveBackend && imageFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-400/30 bg-violet-500/10 p-3.5">
              <div className="text-xs text-violet-100">
                <strong>Gemini Vision Inspection:</strong> Pre-fill observable public attributes
                (category, item, brand, colour) from your image.
              </div>
              <button
                type="button"
                disabled={isAnalyzingImage}
                onClick={async () => {
                  setIsAnalyzingImage(true);
                  try {
                    const ai = await backendApi.analyzeImage(imageFiles[0]);
                    if (ai.item && ai.item !== 'unknown') setItemName(ai.item);
                    if (ai.brand && ai.brand !== 'unknown') setBrand(ai.brand);
                    if (ai.colour && ai.colour !== 'unknown') setColour(ai.colour);
                    const matchedCat = CATEGORIES.find(
                      (c) => c.toLowerCase() === ai.category.toLowerCase()
                    );
                    if (matchedCat) setCategory(matchedCat);
                    showToast({
                      title: `Gemini Vision (${ai.model_used})`,
                      description: `Extracted observable traits (${Math.round(ai.confidence * 100)}% confidence).`,
                      variant: 'success',
                    });
                  } catch (err) {
                    showToast({
                      title: 'Gemini Vision Unavailable',
                      description:
                        err instanceof Error ? err.message : 'GEMINI_API_KEY not configured.',
                      variant: 'warning',
                    });
                  } finally {
                    setIsAnalyzingImage(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/25 border border-violet-400/40 px-3.5 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/35 disabled:opacity-60 transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {isAnalyzingImage ? 'Analyzing Image...' : 'Analyze Photo with Gemini'}
              </button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Found Date &amp; Time *
              </label>
              <input
                type="datetime-local"
                value={eventDateTime}
                onChange={(e) => setEventDateTime(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
              />
              {errors.eventDateTime && (
                <p className="mt-1 text-xs text-rose-400">{errors.eventDateTime}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Campus Zone *
              </label>
              <div className="relative">
                <MapPin className="absolute left-3.5 top-3 h-4 w-4 text-violet-400" />
                <select
                  value={zoneId}
                  onChange={(e) => {
                    const nextZone = e.target.value;
                    setZoneId(nextZone);
                    setCoords(resolveLandmarkCoordinates(nextZone));
                  }}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 py-2.5 pl-10 pr-3.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} ({z.buildingCode})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <LocationPickerMap
            zoneId={zoneId}
            latitude={coords.lat}
            longitude={coords.lng}
            onSelectCoordinates={(lat, lng, matchedZone) => {
              setCoords({ lat, lng });
              if (matchedZone) setZoneId(matchedZone);
            }}
          />

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Found Location *
            </label>
            <input
              type="text"
              value={locationDetail}
              onChange={(e) => setLocationDetail(e.target.value)}
              placeholder="e.g., Union Booth #12 near Espresso Bar"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
            {errors.locationDetail && (
              <p className="mt-1 text-xs text-rose-400">{errors.locationDetail}</p>
            )}
          </div>

          {/* Private Identifying Clues */}
          <div className="rounded-2xl border border-violet-400/35 bg-violet-500/10 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                <Lock className="h-3.5 w-3.5 text-violet-300" />
                Private Identifying Clues (Never Shown in Public Search) *
              </label>
              <span className="rounded-full bg-violet-950/80 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                PRIVATE VAULT
              </span>
            </div>
            <textarea
              rows={3}
              value={privateClues}
              onChange={(e) => setPrivateClues(e.target.value)}
              placeholder="Contents inside wallet/pouch, lockscreen image, engraving, last 4 digits of ID/serial..."
              className="w-full rounded-xl border border-violet-400/30 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
            />
            {errors.privateClues && (
              <p className="text-xs text-rose-400">{errors.privateClues}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Finder Contact Preference
            </label>
            <select
              value={contactPreference}
              onChange={(e) => setContactPreference(e.target.value as ContactPreference)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
            >
              <option value="security_desk_only">
                Handed to Campus Security Desk (No Direct Contact)
              </option>
              <option value="in_app_chat">FINDORA Encrypted In-App Relay</option>
              <option value="campus_email">Campus Email Relay</option>
              <option value="sms_relay">Anonymous SMS Relay</option>
            </select>
          </div>

          {(Object.keys(errors).length > 0 || submitError) && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {submitError || 'Please complete all required fields above.'}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-5">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 hover:brightness-110 disabled:opacity-60 transition"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isSubmitting ? 'Encrypting & Saving...' : 'Submit Found Item Report'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
};
