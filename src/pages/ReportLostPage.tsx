import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FilePlus2, MapPin, Sparkles } from 'lucide-react';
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

export const ReportLostPage: React.FC = () => {
  const { zones, createLostReport, isSubmitting, isLiveBackend } = useAppData();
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
  const [eventDateTime, setEventDateTime] = useState('2026-12-10T09:30');
  const [zoneId, setZoneId] = useState(zones[0]?.id || 'zone-library');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() =>
    resolveLandmarkCoordinates(zones[0]?.id || 'zone-library')
  );
  const [locationDetail, setLocationDetail] = useState('');
  const [uniqueCharacteristics, setUniqueCharacteristics] = useState('');
  const [contactPreference, setContactPreference] =
    useState<ContactPreference>('in_app_chat');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const validate = () => {
    const next: Record<string, string> = {};
    if (itemName.trim().length < 2) next.itemName = 'Item name is required.';
    if (brand.trim().length < 1) next.brand = 'Brand or "Unbranded" is required.';
    if (colour.trim().length < 2) next.colour = 'Primary colour is required.';
    if (description.trim().length < 12)
      next.description = 'Please enter at least 12 characters describing the item.';
    if (!eventDateTime) next.eventDateTime = 'Last seen date and time are required.';
    if (locationDetail.trim().length < 3)
      next.locationDetail = 'Specify the room, floor, or landmark.';
    if (uniqueCharacteristics.trim().length < 5)
      next.uniqueCharacteristics =
        'Provide at least one identifying characteristic (sticker, engraving, wear mark).';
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
      const created = await createLostReport({
        itemName: itemName.trim(),
        category,
        brand: brand.trim(),
        colour: colour.trim(),
        description: description.trim(),
        images: images.length > 0 ? images : [DEMO_IMAGES.backpackLost],
        imageFiles,
        eventDateTime,
        locationName: fullLocation,
        zoneId,
        latitude: coords.lat,
        longitude: coords.lng,
        uniqueCharacteristics: uniqueCharacteristics.trim(),
        contactPreference,
        reporterId: user?.id || 'demo-user-student-01',
        reporterName: user?.name || 'Elena Vance',
      });

      showToast({
        title: 'Lost Item Report Logged',
        description: `Case ${created.caseCode} saved.`,
        variant: 'success',
      });
      navigate(`/items/${created.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit report.';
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
              <FilePlus2 className="h-6 w-6 text-cyan-300" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Report Lost Item
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Submit visual and spatial clues so FINDORA AI can correlate your item against found
              reports.
            </p>
          </div>
          <DemoBadge label="Frontend Form Preview" />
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
                placeholder="e.g., Apple MacBook Air 13-inch"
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
                placeholder="e.g., Apple, Sony, Bellroy"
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
                placeholder="e.g., Midnight Navy / Silver"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              {errors.colour && <p className="mt-1 text-xs text-rose-400">{errors.colour}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Description *
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe protective case, contents, size, and context when misplaced..."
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
            label="Upload Multiple Images (Stored in Supabase Storage when connected)"
          />

          {isLiveBackend && imageFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-3.5">
              <div className="text-xs text-cyan-100">
                <strong>Gemini Vision Inspection:</strong> Extract observable item details from your
                uploaded photo without inventing unverified traits.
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
                    const feats = [...ai.visible_features, ...ai.damage].filter(Boolean);
                    if (feats.length > 0) {
                      setUniqueCharacteristics(feats.join('; '));
                    }
                    showToast({
                      title: `Gemini Vision (${ai.model_used})`,
                      description: `Extracted attributes with ${Math.round(ai.confidence * 100)}% confidence.`,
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/25 border border-cyan-400/40 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/35 disabled:opacity-60 transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {isAnalyzingImage ? 'Analyzing Image...' : 'Analyze Photo with Gemini'}
              </button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Last Seen Date &amp; Time *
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
                <MapPin className="absolute left-3.5 top-3 h-4 w-4 text-cyan-400" />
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
              Specific Last Seen Location *
            </label>
            <input
              type="text"
              value={locationDetail}
              onChange={(e) => setLocationDetail(e.target.value)}
              placeholder="e.g., 3rd Floor Quiet Pods near East Window"
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
            {errors.locationDetail && (
              <p className="mt-1 text-xs text-rose-400">{errors.locationDetail}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Unique Identifying Characteristics *
            </label>
            <textarea
              rows={2}
              value={uniqueCharacteristics}
              onChange={(e) => setUniqueCharacteristics(e.target.value)}
              placeholder="Scratches, decals, keychains, serial hints, or custom accessories..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
            {errors.uniqueCharacteristics && (
              <p className="mt-1 text-xs text-rose-400">{errors.uniqueCharacteristics}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Contact Preference
            </label>
            <select
              value={contactPreference}
              onChange={(e) => setContactPreference(e.target.value as ContactPreference)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
            >
              <option value="in_app_chat">FINDORA Encrypted In-App Relay</option>
              <option value="campus_email">Campus Email Notification</option>
              <option value="sms_relay">Anonymous SMS Relay</option>
              <option value="security_desk_only">Campus Security Desk Only</option>
            </select>
          </div>

          {(Object.keys(errors).length > 0 || submitError) && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {submitError || 'Please resolve the highlighted fields before submitting.'}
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
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-60 transition"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isSubmitting ? 'Submitting Report...' : 'Submit Lost Item Report'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
};
